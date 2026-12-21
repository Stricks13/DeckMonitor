$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
$root = (Get-Location).Path
$cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $HOME ".cargo" }
$rustupHome = if ($env:RUSTUP_HOME) { $env:RUSTUP_HOME } else { Join-Path $HOME ".rustup" }
$target = if ($env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR } else { "target" }
$env:CARGO_ENCODED_RUSTFLAGS = @(
    "--remap-path-prefix=$HOME=home"
    "--remap-path-prefix=$cargoHome=cargo"
    "--remap-path-prefix=$rustupHome=rustup"
    "--remap-path-prefix=$root=deckmonitor"
    "-C", "link-arg=/PDBALTPATH:%_PDB%"
) -join [char]31
$env:CARGO_PROFILE_RELEASE_STRIP = "symbols"
cargo build --locked --release
if ($LASTEXITCODE) { exit $LASTEXITCODE }
python scripts/audit.py (Join-Path $target "release/deckmonitor.exe")
exit $LASTEXITCODE
