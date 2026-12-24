# Job records and Aven

A private Org heading describes an opportunity. Its `STAGE` tracks the application.
Aven owns actions, availability and due dates. Multiple Aven tasks can use the
same `job-id`, which is the record's `CUSTOM_ID`. Finishing an action never
changes the application stage.

## Setup

The default devshell includes `jobctl` and VisiData. With Home Manager, enable
`pkms.jobs.enable` in a consumer of `homeManagerModules.tty`. The default path is
`~/Sync/Vaults/Main/org/jobs.org`. Override it with the string option
`pkms.jobs.file`, or use `PKMS_JOBS` or `jobctl -f PATH` at runtime. The Aven
shortcut uses the configured Home Manager path. Aven comes from the host profile.
So does VisiData: the module turns on `programs.visidata` and leaves its package
to the consumer, because nixpkgs' build is broken on Intel Macs.

The module never creates or reads vault data during a build. Keep the file in
your private vault. Choose one initialisation command for an unused destination.

```sh
# Start empty
jobctl init

# Or import a downloaded copy of the earlier job tracker
jobctl init --from-org "$HOME/Downloads/jobs.org"
```

The importer replaces the prototype preamble in the new copy, preserves the
records and research, and stores previous top-level task keywords and dates in
`LEGACY_TASK` and `LEGACY_PLAN` as inactive history. Existing stages survive.
Missing stages default to `lead`. It leaves the original untouched and creates
no Aven tasks. Review the old reminders before archiving the original outside
your agenda. If the destination exists, use a different private path with
`-f` and compare both copies before switching.

## Daily use

```sh
jobctl add lab-linux "Example Lab — Linux" https://example.org/linux --tag linux
jobctl list --tag linux --json
jobctl table --tag linux
jobctl pick
jobctl show lab-linux
jobctl edit lab-linux
jobctl tasks lab-linux
jobctl task lab-linux "Review the role" --project career --available-at tomorrow
# Only after submitting the application
jobctl set lab-linux --expect-stage lead --stage applied --note "Submitted"
```

Use an existing Aven project (`aven project create career` makes one) or omit
`--project` for normal directory routing.
Both Aven subcommands take `--workspace`. `tasks` includes future actions,
completed work and canceled tasks. `task` checks for matching unfinished titles
before creating a todo. This check is local, not a distributed uniqueness
guarantee. Set real deadlines with `--due`. In Aven, press `z j` on a linked
task to open its heading, or `z t` to toggle the existing tock timer.

`table` opens a VisiData snapshot. Use `set` or your editor for persistent
updates. In Emacs, run `org-columns` above the first heading for an editable
view. The CLI expects one top-level heading with a property drawer per role,
a lowercase ID and a primary link first. Put research under subheadings.
Use LF line endings. Save editor buffers before running writes. Local locks
cannot coordinate different synced machines, so use one writer at a time.

## Checks

Run `python3 -B etc/jobs/test_jobctl.py` from the repository root or
`nix build --no-link ".#checks.$(nix eval --impure --raw --expr builtins.currentSystem).jobctl"`.
The offline tests use temporary files and simulated Aven and VisiData processes.
