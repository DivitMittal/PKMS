"""Offline tests. The adapters are mocked so no real Aven workspace is ever used."""

import contextlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import jobctl


class TrackerTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.file = Path(tmp.name) / "a vault" / "jobs.org"
        self.cli("init")
        self.cli("add", "lab", "Lab — Platform", "https://example.org/lab",
                 "--tag", "linux", "--location", "Zürich")

    def cli(self, *args):
        output = io.StringIO()
        original = os.umask(0o077)
        try:
            with patch.object(sys, "argv", ["jobctl", "-f", str(self.file), *args]):
                with contextlib.redirect_stdout(output):
                    jobctl.main()
        finally:
            os.umask(original)
        return output.getvalue()

    def test_record_and_stage(self):
        with self.file.open("a") as fp:
            fp.write("** Research\n:PROPERTIES:\n:CUSTOM_ID: unrelated\n:END:\nNotes\n")
        self.cli("set", "lab", "--stage", "applied", "--expect-stage", "lead",
                 "--checked", "2026-01-02", "--note", "Submitted", "--fit", "Strong")
        row, = json.loads(self.cli("list", "--tag", "linux", "--stage", "applied", "--json"))
        self.assertEqual(row["checked"], "[2026-01-02 Fri]")
        self.assertEqual(row["fit"], "Strong")
        self.assertEqual(row["location"], "Zürich")
        self.assertEqual(row["links"], ["https://example.org/lab"])
        self.assertIn("Submitted\n** Research", self.cli("show", "lab"))
        data = self.file.read_bytes()
        self.cli("set", "lab", "--stage", "applied")
        self.assertEqual(data, self.file.read_bytes())
        self.assertEqual(self.file.stat().st_mode & 0o777, 0o600)

    def test_refuse_unsafe_updates(self):
        data = self.file.read_bytes()
        for args in [("add", "lab", "Another", "https://example.org/other"),
                     ("add", "another", "Another", "https://example.org/lab/"),
                     ("set", "lab", "--checked", "2026-02-29"),
                     ("set", "lab", "--stage", "offer", "--expect-stage", "interview"),
                     ("show", "missing")]:
            with self.subTest(args=args), self.assertRaises(ValueError):
                self.cli(*args)
        with self.assertRaises(FileExistsError):
            self.cli("init")
        with self.assertRaises(ValueError):
            jobctl.save(self.file, b"stale", ["lost edit"])
        self.assertEqual(data, self.file.read_bytes())

    def test_parallel_writers_queue(self):
        command = [sys.executable, "-B", jobctl.__file__, "-f", str(self.file), "set", "lab"]
        writers = [subprocess.Popen([*command, "--note", f"note {n}"], stdout=subprocess.DEVNULL)
                   for n in range(8)]
        self.assertEqual([w.wait() for w in writers], [0] * 8)
        self.assertEqual(self.file.read_text().count("] note "), 8)

    def test_import_is_inert(self):
        old = self.file.with_name("original.org")
        data = ("#+TITLE: Old tracker\n* TODO [#A] Example :job:\n"
                "SCHEDULED: <2026-01-02 Fri>\n:PROPERTIES:\n:CUSTOM_ID: role\n:END:\n"
                "[[https://example.org/role][Posting]]\n** Notes\nKeep this.\n")
        old.write_text(data)
        self.file.unlink()
        self.cli("init", "--from-org", str(old))
        new = self.file.read_text()
        self.assertEqual(old.read_text(), data)
        self.assertIn(":LEGACY_TASK: TODO", new)
        self.assertIn(":LEGACY_PLAN: SCHEDULED: [2026-01-02 Fri]", new)
        self.assertNotIn("* TODO", new)
        self.assertIn("** Notes\nKeep this.", new)
        self.assertIn(":STAGE: lead", new)

    def test_only_line_feeds_end_a_line(self):
        with self.file.open("a") as fp:
            fp.write("Pasted\x0c* page\u2028* two\n")
        self.cli("add", "next", "Next", "https://example.org/next")
        rows = json.loads(self.cli("list", "--json"))
        self.assertEqual([r["id"] for r in rows], ["lab", "next"])
        lines = self.file.read_bytes().split(b"\n")
        self.assertTrue(lines[rows[1]["line"] - 1].startswith(b"* [#B] Next"))

    def test_blocker_and_empty_path_variable(self):
        self.cli("set", "lab", "--blocker", "Needs a visa")
        row, = json.loads(self.cli("list", "--json"))
        self.assertEqual(row["blocker"], "Needs a visa")
        with patch.dict(os.environ, PKMS_JOBS=""), patch.object(sys, "argv", ["jobctl", "list"]):
            self.assertEqual(jobctl.parse().file, jobctl.DEFAULT)

    @patch("jobctl.shutil.which", side_effect=lambda name: "/bin/visidata" if name == "visidata" else None)
    @patch("jobctl.subprocess.run")
    def test_table_is_a_snapshot(self, run, which):
        before = self.file.read_bytes()
        self.cli("table", "--tag", "linux")
        self.assertEqual(run.call_args.args[0], ["/bin/visidata", "-f", "json", "-"])
        self.assertEqual(json.loads(run.call_args.kwargs["input"])[0]["id"], "lab")
        self.assertEqual(before, self.file.read_bytes())
        which.side_effect = lambda name: None
        with self.assertRaisesRegex(ValueError, "VisiData"):
            self.cli("table")

    @patch("jobctl.subprocess.run")
    @patch("jobctl.subprocess.check_output")
    def test_first_link_in_a_workspace(self, output, run):
        # `aven list --metadata job-id=…` fails until some task has used the key.
        output.return_value = "[]"
        self.assertEqual(json.loads(self.cli("tasks", "lab")), [])
        self.cli("task", "lab", "Check posting")
        self.assertTrue(all("metadata" in call.args[0] for call in output.call_args_list))
        run.assert_called_once()

    @patch("jobctl.subprocess.check_output")
    def test_tasks_include_finished_deferred_actions(self, output):
        def reply(command, **_):
            if "metadata" in command:
                return '[{"key": "job-id"}]'
            early = "done" in command
            return json.dumps([dict(id="early", status="done")] if early else [])
        output.side_effect = reply
        self.assertEqual(json.loads(self.cli("tasks", "lab")), [dict(id="early", status="done")])

    @patch("jobctl.subprocess.run")
    @patch("jobctl.subprocess.check_output")
    def test_link_and_duplicate(self, output, run):
        before = self.file.read_bytes()
        future = dict(id="future", status="todo", title="Check posting", ref="EX-0001")
        fields = '[{"key": "job-id"}]'
        output.side_effect = [fields, "[]", json.dumps([future]), fields, "[]", "[]"]
        with self.assertRaisesRegex(ValueError, "Already open"):
            self.cli("task", "lab", "Check posting")
        run.assert_not_called()
        self.assertIn("--upcoming", output.call_args.args[0])
        self.cli("task", "lab", "Tailor CV", "--project", "career", "--available-at", "tomorrow")
        self.assertIn("--all-projects", output.call_args.args[0])
        run.assert_called_once_with(
            ["aven", "add", "Tailor CV", "--status", "todo", "--metadata", "job-id=lab",
             "--project", "career", "--available-at", "tomorrow"], check=True)
        self.assertEqual(before, self.file.read_bytes())

    @patch("jobctl.subprocess.run")
    @patch("jobctl.subprocess.check_output")
    def test_focused_uses_tui_workspace_and_db(self, output, run):
        ctx = self.file.with_name("context.json")
        ctx.write_text(json.dumps({"workspace": {"key": "personal"},
                                   "invocation": {"db_path": "/example/db",
                                                  "aven_exe": "/example/aven"},
                                   "selection": {"primary": {"ref": "EX-0001"}}}))
        output.return_value = '{"metadata":{"job-id":"lab"}}'
        with patch.dict(os.environ, AVEN_COMMAND_CONTEXT=str(ctx), VISUAL="nvim"):
            self.cli("focused")
            output.assert_called_once_with(
                ["/example/aven", "--db", "/example/db", "--workspace", "personal", "show", "EX-0001",
                 "--full", "--json"], text=True)
            line = self.file.read_text().splitlines().index("* [#B] Lab — Platform  :job:linux:") + 1
            run.assert_called_once_with(["nvim", f"+{line}", str(self.file)], check=True)
            output.return_value = '{"metadata":{}}'
            with self.assertRaisesRegex(ValueError, "job-id"):
                self.cli("focused")


if __name__ == "__main__":
    unittest.main()
