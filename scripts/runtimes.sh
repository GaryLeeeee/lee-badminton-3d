#!/bin/sh
# Redistributable platform runtimes for the desktop packages.
set -eu
dir=${RUNTIME_DIR:-test-results/runtime}
mkdir -p "$dir/macarm" "$dir/win32/package/bin"
base=https://nodejs.org/dist/v22.24.0
mac=node-v22.24.0-darwin-arm64
if [ ! -f "$dir/macarm/$mac.tar.gz" ]; then
  curl --fail --location --retry 2 "$base/$mac.tar.gz" -o "$dir/macarm/$mac.tar.gz"
fi
if [ ! -f "$dir/win32/package/bin/node.exe" ]; then
  curl --fail --location --retry 2 "$base/win-x64/node.exe" -o "$dir/win32/package/bin/node.exe"
fi
cd "$dir"
printf '%s  %s\n' 3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b "macarm/$mac.tar.gz" f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825 win32/package/bin/node.exe | shasum -a 256 -c -
tar -xzf "macarm/$mac.tar.gz" -C macarm "$mac/bin/node" "$mac/LICENSE"

