<h1 align='center'>PKMS</h1>
<div align='center'>
    <p>Personal knowledge management tooling, after the Zettelkasten method.</p>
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

______________________________________________________________________

<div align='center'>
    <a href="https://github.com/DivitMittal/PKMS/actions/workflows/flake-check.yml">
        <img src="https://github.com/DivitMittal/PKMS/actions/workflows/flake-check.yml/badge.svg" alt="nix-flake-check"/>
    </a>
    <a href="https://github.com/DivitMittal/PKMS/actions/workflows/flake-lock-update.yml">
        <img src="https://github.com/DivitMittal/PKMS/actions/workflows/flake-lock-update.yml/badge.svg" alt="flake-lock-update"/>
    </a>
</div>

______________________________________________________________________

The tooling plane of a plain-text knowledge system: Zettelkasten notes, Org
agendas, tasks and time intervals over one private vault. The vault itself is
not in this repository.

| Concern | Implementation |
| --- | --- |
| Notes | [zk](https://github.com/zk-org/zk) with templated short ids, and an [Obsidian](https://obsidian.md/) workspace over the same files |
| Agenda and graph | Org and [org-roam](https://www.orgroam.com/), shared by [Neovim](https://neovim.io/) ([Vim-Cfg](https://github.com/DivitMittal/Vim-Cfg)) and [Doom Emacs](https://github.com/doomemacs/core) ([Emacs-Cfg](https://github.com/DivitMittal/Emacs-Cfg)) |
| Tasks | [Aven](https://aventasks.dev), local-first, with a TUI for people and a CLI for agents |
| Time | [tock](https://github.com/kriuchkov/tock) and [Timewarrior](https://timewarrior.net/) over one interval format |
| Records | `jobctl`, structured Org property drawers with [VisiData](https://www.visidata.org/) projections |

```mermaid
flowchart LR
  vault[("private vault<br/>Markdown · Org")]
  zk["zk · Obsidian"] <--> vault
  org["Neovim · Emacs"] <--> vault
  rec["jobctl"] <--> vault
  rec -- "stable id" --> aven["Aven"]
  aven -- "start · stop" --> tock["tock"] <--> tw[("Timewarrior<br/>intervals")]
```

- **Plain text is the interface.** Tools share files and formats, not APIs, so any one of them can be replaced.
- **Lifecycles stay separate.** Records hold state, tasks hold actions and intervals hold effort, joined by stable ids. Closing one never advances another.
- **Delivery.** Two [Home Manager](https://github.com/nix-community/home-manager) modules, terminal and graphical, consumed by [infra-nixCfg](https://github.com/DivitMittal/infra-nixCfg), plus a devshell with an isolated time store.
- **Assurance.** The record tool runs offline tests against simulated task and table backends as a flake check.

## Constraints

- Record locks are local to one machine, so synchronised vaults need a single writer at a time.
- Aven's custom commands are experimental upstream.
- Builds never read vault content.

## References

- [Operation](docs/operation.md) and [records](etc/jobs/README.md)
- [MIT](LICENSE) for first-party files. Bundled Obsidian plugins and themes keep [their own licences](.obsidian/THIRD-PARTY.md).
