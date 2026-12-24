## jobctl: records in the private Org vault. Aven and VisiData come from the
## profile; nixpkgs' VisiData is broken on x86_64-darwin.
pkgs:
pkgs.writeShellApplication {
  name = "jobctl";
  runtimeInputs = [pkgs.fzf];
  text = ''
    exec ${pkgs.python3}/bin/python3 ${../../etc/jobs/jobctl.py} "$@"
  '';
}
