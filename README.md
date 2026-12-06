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

## Org-mode

Org files live in `Vaults/Main/org`, shared by Neovim ([Vim-Cfg](https://github.com/DivitMittal/Vim-Cfg)) and Doom Emacs ([emacs-Cfg](https://github.com/DivitMittal/emacs-Cfg)). Roam notes go in its `roam/` subdirectory.

The devshell provides two views:

- `org-agenda`: opens the agenda in Neovim.
- `org-graph`: opens the [org-roam-ui](https://github.com/org-roam/org-roam-ui) graph in the browser, starting the Emacs daemon if needed.

## Taskwarrior & Timewarrior

Org-mode is the main planner. The devshell also ships [Taskwarrior](https://taskwarrior.org/) 3, [taskwarrior-tui](https://github.com/kdheepak/taskwarrior-tui) and [Timewarrior](https://timewarrior.net/) so you can try them out. Each one maps to part of the org workflow:

| Tool | Scope | Org-mode equivalent |
| --------------- | ---------------------------------------------------------------------------- | ----------------------------- |
| `task` | CLI task DB: projects, tags, due/wait/scheduled dates, recurrence, dependencies, urgency scoring, custom reports | TODO keywords, agenda views |
| `taskwarrior-tui` | Interactive TUI over `task` reports (filter, edit, start/stop, bulk modify) | Agenda buffer |
| `timew` | Time tracking: intervals, tags, summaries, reports | `CLOCK:` entries, clock reports |

The devshell keeps everything scoped to this repo, so it never touches the user-profile Taskwarrior config or data:

- Config is tracked in `etc/taskwarrior/taskrc` and `etc/timewarrior/timewarrior.cfg`.
- Data goes in `.taskwarrior/` and `.timewarrior/`, both gitignored. The generated `.taskwarrior/taskrc` includes the tracked config and catches local writes such as `task config` and `task news`.
- Timewarrior's `on-modify` hook is installed, so `task <id> start/stop` also starts and stops a `timew` interval tagged with the task's project, tags and description.
