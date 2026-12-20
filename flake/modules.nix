{inputs, ...}: {
  # home-manager modules for the PKMS tooling, consumed by infra-nixCfg:
  # `tty` (zk, tock, Aven config, Taskwarrior switched off) and `gui` (Obsidian). Host-specific
  # choices, such as the Obsidian package on macOS and the zk author, stay in
  # infra-nixCfg.
  flake.homeManagerModules = {
    tty.imports = [(inputs.import-tree ../home/tty)];
    gui.imports = [(inputs.import-tree ../home/gui)];
  };
}
