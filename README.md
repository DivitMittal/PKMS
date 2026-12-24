<h1 align='center'>PKMS</h1>
<div align='center'>
    <p></p>
    <div align='center'>
        <a href='https://github.com/DivitMittal/PKMS'>
            <img src='https://img.shields.io/github/repo-size/DivitMittal/PKMS?&style=for-the-badge&logo=github'>
        </a>
        <a href='https://github.com/DivitMittal/PKMS/blob/main/LICENSE'>
            <img src='https://img.shields.io/static/v1.svg?style=for-the-badge&label=License&message=MIT&logo=unlicense'/>
        </a>
    </div>
    <br>
</div>

A [PKMS](https://www.reddit.com/r/PKMS/)(Personal Knowledge Management System) in [Obsidian](https://obsidian.md/)-style markdown following the [Zettelkasten](https://www.wikiwand.com/en/articles/Zettelkasten) method.

______________________________________________________________________

<div align='center'>
    <a href="https://github.com/DivitMittal/PKMS/actions/workflows/flake-check.yml">
        <img src="https://github.com/DivitMittal/PKMS/actions/workflows/.github/workflows/flake-check.yml/badge.svg" alt="nix-flake-check"/>
    </a>
    <a href="https://github.com/DivitMittal/PKMS/actions/workflows/flake-lock-update.yml">
        <img src="https://github.com/DivitMittal/PKMS/actions/workflows/flake-lock-update.yml/badge.svg" alt="flake-lock-update"/>
    </a>
</div>

______________________________________________________________________

## Home modules

The flake exports two home-manager modules, which [infra-nixCfg](https://github.com/DivitMittal/infra-nixCfg) imports:

- `homeManagerModules.tty` (`home/tty/`): [zk](https://github.com/zk-org/zk) with the templates in `etc/zk/templates`, [tock](https://github.com/kriuchkov/tock) for time tracking, the [Aven](https://aventasks.dev) config with its tock commands, and Taskwarrior, which is switched off. The `aven` binary itself comes from [ai-nixCfg](https://github.com/DivitMittal/ai-nixCfg).
- `homeManagerModules.gui` (`home/gui/`): [Obsidian](https://obsidian.md/).

Host-specific choices stay in infra-nixCfg, such as the Obsidian package on macOS and the zk author.

## Org-mode

Org files live in `Vaults/Main/org`, shared by Neovim ([Vim-Cfg](https://github.com/DivitMittal/Vim-Cfg)) and Doom Emacs ([emacs-Cfg](https://github.com/DivitMittal/emacs-Cfg)). Roam notes go in its `roam/` subdirectory.

The devshell provides two views:

- `org-agenda`: opens the agenda in Neovim.
- `org-graph`: opens the [org-roam-ui](https://github.com/org-roam/org-roam-ui) graph in the browser, starting the Emacs daemon if needed.

## Job search

[Job records](etc/jobs/README.md) live in the private Org vault. Use `jobctl` for records, VisiData for table views and Aven for next actions. Enabling `pkms.jobs.enable` adds `z j` in Aven to open the selected task's linked record. The CLI is also in the devshell.

## Time tracking

For time tracking (intervals, tags, summaries, reports), the counterpart of org's `CLOCK:` entries and clock reports, there is [tock](https://github.com/kriuchkov/tock), a Go CLI with a TUI (`tock calendar`, `tock list`). It writes Timewarrior's data format, so [Timewarrior](https://timewarrior.net/) (`timew`) reads and edits the same intervals.

- **User profile:** the `tty` module installs tock and keeps its data in `~/.local/share/timewarrior/data`.
- **Devshell:** `tock` and `timew` both use `.timewarrior/` in this repo (gitignored), with the Timewarrior config tracked in `etc/timewarrior/timewarrior.cfg`.

### Aven and tock

The Aven config adds two time-tracking commands to its TUI (custom commands are experimental in Aven):

- `z t` or `:tock`: start tracking the selected task, or stop if tock is already tracking it. The activity takes the task's project, its title as the description, and its ref (such as `APP-7KQ9`) plus `aven` as tags. Starting a task ends whatever tock was tracking.
- `z s` or `:tock-stop`: stop whatever tock is tracking.

The bridge is `etc/aven/aven-tock.sh`, which reads the task JSON that Aven sends on stdin. `tock list` or `timew summary aven` then shows the time per task.

### Taskwarrior

Taskwarrior and taskwarrior-tui are switched off (`enableTaskwarrior = false` in `flake/devshells.nix`). Their config (`etc/taskwarrior/taskrc`) and the devshell wiring are kept; setting the flag to `true` brings back `task`, `taskwarrior-tui`, the generated `.taskwarrior/taskrc` and the `on-modify` hook that mirrors `task <id> start/stop` into `timew`.

## License

[MIT](LICENSE) for my own files. The Obsidian plugins and themes in `.obsidian/` keep their own licenses, listed in [THIRD-PARTY.md](.obsidian/THIRD-PARTY.md).
