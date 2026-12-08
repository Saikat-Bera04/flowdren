# Flowdren: commands

Run everything from the **repo root**. This is an Anchor program, not a Rust binary, so do **not** use `cargo run`.

## Day to day

| When | Command |
|---|---|
| Install JS dependencies | `npm install` and `npm --prefix web install` |
| Build the program (sbpf v0), the IDL and the TS types, and copy the IDL into `web/` | `npm run build` |
| Run the protocol tests (LiteSVM, real PREDICT bytecode, no validator) | `npm run test:protocol` |
| Build and test | `npm test` |
| Run the web app | `npm --prefix web run dev` |
| Production-build the web app | `npm --prefix web run build` |
| Refresh the PREDICT bytecode fixtures from devnet | `npm run fixtures:dump` |
| Run the full journey on devnet (program must be deployed) | `npm run devnet:e2e` |

## First time / new machine (macOS or Linux)

```bash
# Solana CLI (Agave)
sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"

# Anchor 0.31.1: prebuilt binaries exist for macOS (arm64, x64), Linux x64 and Windows
curl -L -o ~/.local/bin/anchor \
  https://github.com/coral-xyz/anchor/releases/download/v0.31.1/anchor-0.31.1-aarch64-apple-darwin
chmod +x ~/.local/bin/anchor
# (or: cargo install --git https://github.com/coral-xyz/anchor --tag v0.31.1 avm && avm install 0.31.1)

solana --version && anchor --version && node --version
npm install && npm run build && npm run test:protocol
```

## Devnet

```bash
solana-keygen new -o ~/.config/solana/id.json     # only if you have no keypair
solana config set -u devnet
solana airdrop 2                                  # rate-limited; or use https://faucet.solana.com
anchor keys sync && npm run build                 # only when adopting a NEW program ID
solana program deploy -u devnet target/deploy/flowdren.so --program-id target/deploy/flowdren-keypair.json
npm run devnet:e2e
```

## Troubleshooting

### `Failed to add program: invalid account data` in tests, or deploy rejected

`cargo-build-sbf` from Agave 4.x targets **sbpf v3** by default. LiteSVM 0.8 and the deployed PREDICT program both use v0. `npm run build` passes `--arch v0`. A plain `anchor build` does not, so use the npm script. To check the output, look at `e_flags` in `target/deploy/flowdren.so`: it should be 0.

### `Cannot find module …/tests/helpers` (Node 22.18+ / 26)

Node now strips TypeScript natively, which bypasses ts-node. The npm scripts set `NODE_OPTIONS=--no-experimental-strip-types`. Use them instead of calling `ts-mocha` directly.

### `cargo` hangs with no CPU use

Another cargo process, such as an interrupted `avm` or `cargo install`, is holding the package-cache lock. Find it with `ps aux | grep cargo`, stop it, and retry. The Anchor prebuilt binary above avoids the long `avm` compile entirely.

### `feature edition2024 is required`

`.cargo/config.toml` sets the MSRV-aware resolver. If it comes back after a blind `cargo update`, pin the crate named in the error to its previous version: `cargo update -p <crate> --precise <ver>`.

### Windows: `anchor build` fails

#### A. “Solana toolchain is corrupted”

`--force-tools-install` alone often **reuses** a broken cache. Wipe, then reinstall.

```powershell
# 1) Remove broken cache + unlink
rustup toolchain uninstall solana
Remove-Item -Recurse -Force "$env:USERPROFILE\.cache\solana\v1.47" -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force "C:\solana\bin\platform-tools-sdk\sbf\dependencies\platform-tools" -ErrorAction SilentlyContinue

# 2) Download + extract platform-tools (v1.47 matches this Solana CLI)
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\.cache\solana\v1.47\platform-tools" | Out-Null
curl.exe -L -o "$env:USERPROFILE\.cache\solana\v1.47\platform-tools-windows-x86_64.tar.bz2" `
  https://github.com/anza-xyz/platform-tools/releases/download/v1.47/platform-tools-windows-x86_64.tar.bz2
tar -xjf "$env:USERPROFILE\.cache\solana\v1.47\platform-tools-windows-x86_64.tar.bz2" `
  -C "$env:USERPROFILE\.cache\solana\v1.47\platform-tools" --strip-components 1
Remove-Item "$env:USERPROFILE\.cache\solana\v1.47\platform-tools-windows-x86_64.tar.bz2"

# 3) Link into Solana SDK
cmd /c mklink /J "C:\solana\bin\platform-tools-sdk\sbf\dependencies\platform-tools" `
  "$env:USERPROFILE\.cache\solana\v1.47\platform-tools"
New-Item -ItemType File -Force -Path "C:\solana\bin\platform-tools-sdk\sbf\dependencies\platform-tools-v1.47.md" | Out-Null

# 4) Windows 2.2.14 workaround: cargo-build-sbf looks for rustc/cargo WITHOUT .exe
$bin = "$env:USERPROFILE\.cache\solana\v1.47\platform-tools\rust\bin"
Copy-Item "$bin\rustc.exe" "$bin\rustc" -Force
Copy-Item "$bin\cargo.exe" "$bin\cargo" -Force
rustup toolchain link solana "$env:USERPROFILE\.cache\solana\v1.47\platform-tools\rust"

# 5) Rebuild
cargo-build-sbf
# or
anchor build
```

Need ~3 GB free on `C:` for download + extract.

#### B. `feature edition2024 is required`

Solana’s bundled Cargo is **1.84** and cannot parse some newer crates. This repo already has:

- `.cargo/config.toml` — MSRV fallback resolver  
- pinned versions in `Cargo.lock`

If it comes back after a blind `cargo update`:

```powershell
cargo generate-lockfile
cargo update -p blake3 --precise 1.8.2
cargo update -p constant_time_eq --precise 0.3.1
cargo update -p indexmap --precise 2.11.4
# pin any other crate named in the error to the previous version
anchor build
```

#### C. `cargo run` → “a bin target must be available”

Wrong command. Use `anchor build` / `anchor test` from the **repo root**.

---

## Quick decision tree

```
Compile the program?      → npm run build
Run the tests?            → npm run test:protocol
Changed the program?      → npm run build   (also refreshes web/lib/idl)
"invalid account data"?   → you built sbpf v3; use npm run build
Tried cargo run?          → stop; use the npm scripts
```
