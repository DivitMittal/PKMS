"""Job records in a private Org file. Aven owns all actions and reminders."""

import argparse
import datetime as dt
import fcntl
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys
import tempfile


STAGES = ("lead", "applied", "interview", "offer", "accepted", "declined",
          "rejected", "withdrawn", "closed")
HEADER = """#+TITLE: Opportunities
#+CATEGORY: Jobs
#+STARTUP: overview
#+PROPERTY: STAGE_ALL """ + " ".join(STAGES) + """
#+COLUMNS: %36ITEM(Role) %12STAGE %16LOCATION %16ACCESS %14FIT %12CHECKED %20CUSTOM_ID
"""
KEY = re.compile(r"[a-z0-9][a-z0-9_-]*")
HEAD = re.compile(r"\* +(?:(TODO|STRT|WAIT|HOLD|DONE|KILL) +)?"
                  r"(?:\[#([ABC])\] +)?(.+?)(?: +(:[\w@#%:]+:))?")
PLAN = re.compile(r"^\s*(?:SCHEDULED|DEADLINE|CLOSED):")
FIELDS = ("stage", "location", "access", "fit", "checked", "blocker")
DEFAULT = "~/Sync/Vaults/Main/org/jobs.org"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def single(value):
    require(value.strip() and value.isprintable(), "Expected a single nonempty line")
    return value.strip()


def date_stamp(day):
    dow = "Mon Tue Wed Thu Fri Sat Sun".split()[day.weekday()]
    return f"[{day.isoformat()} {dow}]"


def scan(lines):
    """Parse only the top-level record structure. Leave bodies and subtrees alone."""
    starts = [i for i, line in enumerate(lines) if line.startswith("* ")]
    records = {}
    for i, end in zip(starts, starts[1:] + [len(lines)]):
        match = HEAD.fullmatch(lines[i].rstrip())
        require(match, f"Invalid heading on line {i+1}")
        keyword, priority, title, tags = match.groups()
        p = i + 1
        plan = lines[p].strip() if p < end and PLAN.match(lines[p]) else ""
        p += bool(plan)
        require(p < end and lines[p].strip().upper() == ":PROPERTIES:",
                f"Expected property drawer at line {p+1}")
        p += 1
        props = {}
        while p < end and lines[p].strip().upper() != ":END:":
            field = re.fullmatch(r"\s*:([^:\s]+):\s*(.*)", lines[p].rstrip())
            require(field and field[1].lower() not in props, f"Invalid property at line {p+1}")
            props[field[1].lower()] = field[2]
            p += 1
        key = props.get("custom_id", "")
        require(p < end and KEY.fullmatch(key) and key not in records,
                f"Bad drawer, missing or duplicate CUSTOM_ID at line {i+1}")
        links = re.findall(r"\[\[(https?://[^\]\s]+)\]", "".join(lines[p+1:end]))
        records[key] = dict(
            id=key, title=title, stage=props.get("stage", "lead"),
            location=props.get("location"), fit=props.get("fit"), access=props.get("access"),
            checked=props.get("checked"), origin=props.get("origin"), blocker=props.get("blocker"),
            tags=tags.strip(":").split(":") if tags else [], priority=priority,
            links=links, line=i+1, end=end, legacy_state=keyword, legacy_plan=plan or None,
        )
    return records


def read(raw):
    # Only LF ends a line, as in the editors. str.splitlines also breaks on form
    # feeds and Unicode separators, which pasted postings contain.
    lines = re.findall(r"[^\n]*\n|[^\n]+", raw.decode("utf-8"))
    return lines, scan(lines)


def set_property(lines, row, name, value):
    p = row["line"] + bool(row["legacy_plan"]) + 1
    while lines[p].strip().upper() != ":END:":
        if lines[p].strip().upper().startswith(f":{name}:"):
            break
        p += 1
    indent = lines[p][:len(lines[p]) - len(lines[p].lstrip())]
    insert = lines[p].strip().upper() == ":END:"
    lines[p:p+int(not insert)] = [f"{indent}:{name}: {value}\n"]


def initialize(path, source):
    """Only create a new file. Never write to the import source or to Aven."""
    lines = HEADER.splitlines(True)
    if source:
        old, records = read(source.expanduser().read_bytes())
        require(records, "No records to import")
        for row in records.values():
            part = old[row["line"]-1:row["end"]]
            if row["legacy_state"]:
                part[0] = re.sub(r"^\* +\w+ +", "* ", part[0])
            if row["legacy_plan"]:
                del part[1]
            local = dict(line=1, legacy_plan=None)
            set_property(part, local, "STAGE", row["stage"])
            if row["legacy_state"]:
                set_property(part, local, "LEGACY_TASK", row["legacy_state"])
            if row["legacy_plan"]:
                # Make old reminders inactive even when shown in an agenda.
                inactive = row["legacy_plan"].replace("<", "[").replace(">", "]")
                set_property(part, local, "LEGACY_PLAN", inactive)
            lines.extend(["\n", *part])
        require(list(scan(lines)) == list(records), "Import changed the job IDs")
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with path.open("x", encoding="utf-8") as output:
        output.writelines(lines)
    print(f"Created {path} with {len(scan(lines))} records")


def append_record(lines, records, a):
    require(KEY.fullmatch(a.id) and a.id not in records, "Use a unique lowercase job ID")
    require(re.fullmatch(r"https?://[^\s\[\]]+", a.url), "Invalid posting URL")
    require(all(a.url.rstrip("/") != url.rstrip("/")
                for row in records.values() for url in row["links"][:1]), "Duplicate posting")
    require(all(re.fullmatch(r"[\w@#%]+", t) for t in a.tag), "Use one word per tag")
    tags = ":".join(dict.fromkeys(["job", *a.tag]))
    if lines and not lines[-1].endswith("\n"):
        lines[-1] += "\n"
    lines.extend([
        "\n", f"* [#B] {a.title}  :{tags}:\n", ":PROPERTIES:\n",
        f":CUSTOM_ID: {a.id}\n", ":STAGE: lead\n", f":LOCATION: {a.location}\n",
        f":CREATED: {date_stamp(dt.date.today())}\n", ":END:\n",
        f"[[{a.url}][Posting]]\n",
    ])


def amend(lines, row, a):
    if a.expect_stage:
        require(row["stage"] == a.expect_stage, "Stage changed. Re-read the record.")
    changes = []
    end = row["end"]
    for key in FIELDS:
        value = getattr(a, key)
        if key == "checked" and value:
            value = date_stamp(dt.date.fromisoformat(value))
        if value and value != row[key]:
            before = len(lines)
            set_property(lines, row, key.upper(), value)
            end += len(lines) - before
            changes.append(f"{key} {row[key] or '-'} → {value}")
    if a.note:
        changes.append(a.note)
    if changes:
        n = next((i for i in range(row["line"], end) if re.match(r"\*{2,} ", lines[i])), end)
        while not lines[n-1].strip():
            n -= 1
        if not lines[n-1].endswith("\n"):
            lines[n-1] += "\n"
        lines.insert(n, f"- {date_stamp(dt.date.today())} " + " · ".join(changes) + "\n")


def open_tracker(path, exclusive):
    """Writers queue on the file, and reopen it if the last one replaced it."""
    while True:
        source = path.open("rb")
        if not exclusive:
            return source
        fcntl.flock(source, fcntl.LOCK_EX)
        if os.path.samestat(os.fstat(source.fileno()), path.stat()):
            return source
        source.close()


def save(path, original, lines):
    data = "".join(lines).encode()
    if data == original:
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".jobctl-", delete=False) as tmp:
        name = Path(tmp.name)
        try:
            tmp.write(data)
            tmp.flush()
            os.fsync(tmp.fileno())
            require(path.read_bytes() == original, "Tracker changed. Re-read before retrying.")
            os.replace(name, path)
        finally:
            name.unlink(missing_ok=True)


def aven_command(workspace, *args, db=None, exe=None):
    command = [exe or "aven"]
    if db:
        command.extend(["--db", db])
    if workspace:
        command.extend(["--workspace", workspace])
    return [*command, *args]


def aven(workspace, *args, **options):
    command = aven_command(workspace, *args, "--json", **options)
    return json.loads(subprocess.check_output(command, text=True))


def linked_tasks(a, *views):
    # Aven rejects a filter on a metadata key that no task has used yet.
    if all(field["key"] != "job-id" for field in aven(a.workspace, "metadata", "list")):
        return []
    tasks = {}
    for view in views:
        for task in aven(a.workspace, "list", "--all-projects",
                         "--metadata", f"job-id={a.id}", *view):
            tasks[task["id"]] = task
    return list(tasks.values())


def task_command(a):
    # Aven hides deferred tasks from --open, and a task finished before its
    # availability date from everything except its own status filter.
    unfinished = (["--open"], ["--upcoming"])
    if a.cmd == "tasks":
        tasks = linked_tasks(a, *unfinished, ["--status", "done"], ["--status", "canceled"])
        print(json.dumps(tasks, ensure_ascii=False, indent=2))
        return
    for task in linked_tasks(a, *unfinished):
        if task["title"].strip().casefold() == a.title.casefold():
            raise ValueError(f"Already open as {task['ref']}")
    args = ["add", a.title, "--status", "todo", "--metadata", f"job-id={a.id}"]
    for field in ("project", "available_at", "due"):
        if getattr(a, field):
            args.extend(["--" + field.replace("_", "-"), getattr(a, field)])
    # Aven has JSON output for list and show but not for add.
    subprocess.run(aven_command(a.workspace, *args), check=True)


def focused_job():
    context = os.environ.get("AVEN_COMMAND_CONTEXT")
    require(context, "Run this from Aven's job command")
    info = json.loads(Path(context).read_text(encoding="utf-8"))
    ref = info["selection"]["primary"]["ref"]
    run = info["invocation"]
    detail = aven(info["workspace"]["key"], "show", ref, "--full",
                  db=run.get("db_path"), exe=run.get("aven_exe"))
    key = detail.get("metadata", {}).get("job-id")
    require(key and KEY.fullmatch(key), "Focused task has no valid job-id metadata")
    return key


def summary(row):
    return (f"{row['id']:<19} {row['stage']:<10} {row['fit'] or '-':<14} "
            f"{row['title']} · {row['location'] or '?'}")


def browse(a, records, lines, path):
    rows = [r for r in records.values() if set(a.tag).issubset(r["tags"])
            and (not a.stage or a.stage == r["stage"])
            and (not a.query or a.query.casefold() in
                 "".join(lines[r["line"]-1:r["end"]]).casefold())]
    if a.cmd == "table":
        cols = ("id", "stage", "title", "location", "access", "fit", "checked", "blocker")
        data = [{k: r[k] for k in cols} for r in rows]
        require(data, "No matching records")
        # The uv-run VisiData on Macs only provides the long name.
        viewer = shutil.which("vd") or shutil.which("visidata")
        require(viewer, "VisiData is not on PATH")
        subprocess.run([viewer, "-f", "json", "-"], input=json.dumps(data), text=True, check=True)
    elif a.cmd == "pick":
        require(rows, "No matching records")
        preview = shlex.join([sys.executable, str(Path(__file__).resolve()), "-f", str(path), "show"])
        result = subprocess.run(
            ["fzf", "--no-multi", "--preview", preview + " {1}", "--preview-window=down,55%,wrap"],
            input="\n".join(map(summary, rows)), stdout=subprocess.PIPE, text=True)
        if result.returncode not in (1, 130):
            result.check_returncode()
            return result.stdout.split()[0]
    elif a.json:
        print(json.dumps(rows, ensure_ascii=False, indent=2))
    else:
        for r in rows:
            print(summary(r))
    return None


def parse():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("-f", "--file", default=os.getenv("PKMS_JOBS") or DEFAULT,
                        help="Private Org file (defaults to $PKMS_JOBS or %(default)s)")
    sub = parser.add_subparsers(dest="cmd", required=True)
    q = sub.add_parser("init", help="Create a new private file, optionally importing the old tracker")
    q.add_argument("--from-org", type=Path)
    for name, helptext in (("list", "Print records"), ("table", "Browse a snapshot in VisiData"),
                           ("pick", "Select with fzf and open in your editor")):
        q = sub.add_parser(name, help=helptext)
        q.add_argument("query", nargs="?")
        q.add_argument("--tag", action="append", default=[], help="Repeat to require several tags")
        q.add_argument("--stage", choices=STAGES)
        if name == "list":
            q.add_argument("--json", action="store_true")
    for name in ("show", "edit"):
        sub.add_parser(name, help=f"{name.title()} a record by ID").add_argument("id")
    sub.add_parser("focused", help="Open the record for the selected Aven task")
    for name, helptext in (("tasks", "List linked Aven tasks as JSON"),
                           ("task", "Create one linked Aven action")):
        q = sub.add_parser(name, help=helptext)
        q.add_argument("id")
        q.add_argument("--workspace")
        if name == "task":
            q.add_argument("title", type=single)
            q.add_argument("--project")
            q.add_argument("--available-at")
            q.add_argument("--due")
    q = sub.add_parser("add", help="Record a lead without creating a task")
    q.add_argument("id")
    q.add_argument("title", type=single)
    q.add_argument("url", type=single)
    q.add_argument("--tag", action="append", default=[])
    q.add_argument("--location", type=single, default="Unconfirmed")
    q = sub.add_parser("set", help="Update record facts or append a dated note")
    q.add_argument("id")
    q.add_argument("--stage", choices=STAGES)
    q.add_argument("--expect-stage", choices=STAGES)
    for key in ("note", *FIELDS[1:]):
        q.add_argument("--" + key, type=single)
    args = parser.parse_args()
    if args.cmd == "set" and not (args.note or any(getattr(args, k) for k in FIELDS)):
        parser.error("Specify a change or --note")
    return args


def main():
    os.umask(0o077)
    a = parse()
    path = Path(a.file).expanduser().resolve()
    if a.cmd == "init":
        return initialize(path, a.from_org)
    if a.cmd == "focused":
        a.id = focused_job()
    with open_tracker(path, a.cmd in ("set", "add", "task")) as source:
        original = source.read()
        lines, records = read(original)
        if a.cmd in ("list", "pick", "table"):
            a.id = browse(a, records, lines, path)
            if not a.id:
                return
        if a.cmd != "add":
            require(a.id in records, f"Unknown job ID {a.id}")
            row = records[a.id]
        if a.cmd == "show":
            print("".join(lines[row["line"]-1:row["end"]]).rstrip())
        elif a.cmd in ("edit", "pick", "focused"):
            require(path.read_bytes() == original, "File changed. Select again.")
            editor = shlex.split(os.getenv("VISUAL") or os.getenv("EDITOR") or "nvim")
            subprocess.run([*editor, f"+{row['line']}", str(path)], check=True)
        elif a.cmd in ("task", "tasks"):
            task_command(a)
        else:
            require(b"\r" not in original, "Convert the tracker to LF before editing")
            if a.cmd == "add":
                append_record(lines, records, a)
            else:
                amend(lines, row, a)
            result = scan(lines)
            require(set(result) == set(records) | {a.id}, "Unexpected change to record IDs")
            save(path, original, lines)
            print(summary(result[a.id]))


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
    except (ValueError, OSError, KeyError, TypeError, subprocess.CalledProcessError) as error:
        if os.getenv("AVEN_COMMAND_CONTEXT") and sys.stdin.isatty():
            # Aven redraws over this terminal as soon as the command exits.
            input(f"\njobctl: {error}\nPress Enter to return to Aven ")
            sys.exit(1)
        sys.exit(f"jobctl: {error}")
