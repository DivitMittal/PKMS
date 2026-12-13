## tock: time tracking CLI and TUI. It keeps its log in Timewarrior's data
## format, so `timew` can still read and edit the same intervals.
{
  config,
  pkgs,
  ...
}: {
  home.packages = [(import ../../pkgs/tock pkgs)];

  xdg.configFile."tock/tock.yaml".source = (pkgs.formats.yaml {}).generate "tock.yaml" {
    backend = "timewarrior";
    timewarrior.data_path = "${config.xdg.dataHome}/timewarrior/data";
    ## The version is pinned by Nix
    check_updates = false;
  };
}
