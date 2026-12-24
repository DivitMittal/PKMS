{
  config,
  lib,
  pkgs,
  ...
}: let
  cfg = config.pkms.jobs;
in {
  options.pkms.jobs = {
    enable = lib.mkEnableOption "private Org job records with Aven actions";
    file = lib.mkOption {
      type = lib.types.str;
      default = "${config.home.homeDirectory}/Sync/Vaults/Main/org/jobs.org";
      description = "Runtime path to the private Org file. Home Manager never imports its contents.";
    };
  };

  config = lib.mkIf cfg.enable {
    home.packages = [(import ../../pkgs/jobctl pkgs)];
    ## For `jobctl table`. The consumer picks the package: nixpkgs' build is
    ## broken on x86_64-darwin.
    programs.visidata.enable = lib.mkDefault true;
    home.sessionVariables.PKMS_JOBS = cfg.file;
  };
}
