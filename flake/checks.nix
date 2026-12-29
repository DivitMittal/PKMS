{inputs, ...}: {
  imports = [inputs.git-hooks.flakeModule];

  perSystem = {
    pkgs,
    lib,
    config,
    ...
  }: let
    cfg = config.pre-commit.settings;
    git = lib.getExe cfg.gitPackage;
    prek = lib.getExe cfg.package;
    ## Every git hook type that some enabled hook runs at (e.g. pre-push for check-added-large-files)
    hookTypes = lib.pipe cfg.installStages [
      (map (s:
        if lib.elem s ["commit" "merge-commit" "push"]
        then "pre-${s}"
        else s))
      (lib.remove "manual")
      lib.unique
    ];
  in {
    checks.jobctl = pkgs.runCommand "jobctl-tests" {} ''
      ${pkgs.python3}/bin/python3 ${../etc/jobs}/test_jobctl.py
      ${import ../pkgs/jobctl pkgs}/bin/jobctl --help > "$out"
    '';

    ## Replaces git-hooks.nix's installer (disabled via `install.enable` below), which breaks in
    ## linked worktrees: it pins `core.hooksPath` to a checkout-relative path (".git/hooks" from
    ## the main worktree), which doesn't exist in linked worktrees (`.worktrees/*`, where `.git`
    ## is a file) so git silently skips hooks there; it also installs hooks against checkout-
    ## relative `.pre-commit-config.yaml`, which fresh worktrees don't have.
    ## Instead: leave `core.hooksPath` unset so git uses the shared `$GIT_COMMON_DIR/hooks`, and
    ## install hooks against a GC-rooted config link inside the common dir so every worktree runs
    ## the same hooks immediately. Also expose `prek` in the devshell for manual `prek run` and
    ## as a PATH fallback.
    devshells.default.devshell = {
      packages = [cfg.package];
      startup.git-hooks-worktrees.text = ''
        __setup_git_hooks_worktrees() {
          local wc common_dir shared_config hook hook_file
          wc=$(${git} rev-parse --show-toplevel 2>/dev/null) || return 0
          common_dir=$(${git} rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 0
          shared_config="$common_dir/pre-commit-config.json"

          ## Points $1 at the generated config (a GC root, so a gc can't break the hooks)
          __link_precommit_config() {
            if [ -e "$1" ] && [ "$(readlink "$1" 2>/dev/null || true)" = "${cfg.configFile}" ]; then
              return 0
            fi
            if [ -e "$1" ] && [ ! -L "$1" ]; then
              echo 1>&2 "git-hooks: refusing to replace non-symlink $1; remove it to get Nix-managed hooks"
              return 1
            fi
            rm -f "$1"
            ${
          if cfg.addGcRoot
          then ''nix-store --add-root "$1" --indirect --realise ${cfg.configFile} >/dev/null''
          else ''ln -s ${cfg.configFile} "$1"''
        }
          }

          ## Match both the current prek store path (refreshes after upgrades/GC) and the shared
          ## config path across prek 0.3.x (`--config="..."`) and 0.5.x (`shlex::try_quote`) formats
          __hook_current() {
            [ -f "$1" ] || return 1
            grep -qF -- "PREK=\"${prek}\"" "$1" || return 1
            grep -qF -- "--config=$shared_config " "$1" \
              || grep -qF -- "--config=\"$shared_config\"" "$1" \
              || grep -qF -- "--config='$shared_config'" "$1"
          }

          ## The checkout-root link is what a manual `prek run` reads
          __link_precommit_config "$wc/${cfg.configPath}" || true

          if ${git} config --local --get-all core.hooksPath >/dev/null 2>&1; then
            ${git} config --local --unset-all core.hooksPath || true
          fi
          if __link_precommit_config "$shared_config"; then
            for hook in ${lib.escapeShellArgs hookTypes}; do
              hook_file="$common_dir/hooks/$hook"
              if ! __hook_current "$hook_file"; then
                ${prek} install -f -c "$shared_config" -t "$hook" || true
              fi
            done
          fi

          unset -f __link_precommit_config __hook_current
        }
        __setup_git_hooks_worktrees
        unset -f __setup_git_hooks_worktrees
      '';
    };

    pre-commit = {
      check.enable = true;

      settings = {
        enable = true;
        ## Installation is done by the `git-hooks-worktrees` devshell startup entry above
        install.enable = false;
        package = pkgs.prek;
        gitPackage = pkgs.gitFull;
        src = ../.;
        excludes = ["flake.lock"];
        default_stages = ["pre-commit"];
        hooks = {
          ## Formatting
          treefmt.enable = false;
          trim-trailing-whitespace = {
            enable = true;
            ## Vendored plugin and theme builds are tracked verbatim for reproducibility;
            ## rewriting them would diverge from upstream releases (and fails `nix flake check` as is)
            excludes = [
              "^\\.obsidian/plugins/[^/]+/(main\\.js|styles\\.css|manifest\\.json)$"
              "^\\.obsidian/themes/[^/]+/(theme\\.css|manifest\\.json)$"
            ];
          };
          mixed-line-endings.enable = false;

          check-added-large-files = {
            enable = true;
            excludes = [
              ## Images
              "\\.png"
              "\\.jpg"
              "\\.jpeg"
              "\\.svg"
              "\\.gif"
            ];
          };
          check-case-conflicts.enable = true;
          check-executables-have-shebangs.enable = true;
          check-shebang-scripts-are-executable.enable = true;

          fix-byte-order-marker.enable = true;
          check-merge-conflicts.enable = true;
          detect-private-keys.enable = true;
        };
      };
    };
  };
}
