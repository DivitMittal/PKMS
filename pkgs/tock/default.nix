## tock from nixpkgs, or built from the same recipe where that nixpkgs has none
pkgs: pkgs.tock or (pkgs.callPackage ./package.nix {})
