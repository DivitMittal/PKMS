## Aven: local-first task manager (TUI for you, CLI and skill for agents).
## The aven binary and the agent skill come from ai-nixCfg; this is the
## user-facing config, plus a palette command that tracks the selected task
## in tock.
{
  config,
  lib,
  pkgs,
  ...
}: let
  job = {
    name = "job";
    description = "Open the focused task's linked job record";
    program = lib.getExe (import ../../pkgs/jobctl pkgs);
    args = ["--file" config.pkms.jobs.file "focused"];
    keys = ["z j"];
    target = "focused";
    execution = "terminal";
  };
  aven-tock = pkgs.writeShellApplication {
    name = "aven-tock";
    runtimeInputs = [pkgs.jq (import ../../pkgs/tock pkgs)];
    text = builtins.readFile ../../etc/aven/aven-tock.sh;
  };
  tock-stop = pkgs.writeShellApplication {
    name = "aven-tock-stop";
    runtimeInputs = [(import ../../pkgs/tock pkgs)];
    text = ''
      # Aven sends JSON on stdin; this command doesn't need it
      cat >/dev/null
      if ! tock stop >/dev/null 2>&1; then
        echo "tock: nothing is being tracked" >&2
        exit 1
      fi
    '';
  };
in {
  ## Aven reads a symlinked config.yaml but never edits it, so `aven config set`
  ## refuses here: change settings in this file instead.
  xdg.configFile."aven/config.yaml".source = (pkgs.formats.yaml {}).generate "aven-config.yaml" {
    ## The version is pinned by Nix; skip the TUI's release checks and update badge
    update.automatic_checks = false;

    ## Custom commands are experimental in Aven; `z` is the prefix it keeps free for them
    tui.commands =
      [
        {
          name = "tock";
          description = "Start or stop tracking the selected task in tock";
          program = lib.getExe aven-tock;
          keys = ["z t"];
          target = "focused";
          execution = "wait";
        }
        {
          name = "tock-stop";
          description = "Stop whatever tock is tracking";
          program = lib.getExe tock-stop;
          keys = ["z s"];
          target = "none";
          execution = "wait";
        }
      ]
      ++ lib.optional config.pkms.jobs.enable job;
  };
}
