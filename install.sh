#!/bin/sh
# Builds the panel and links it into Nimbalyst's extensions folder.
set -e
SRC="$(cd "$(dirname "$0")" && pwd)"
case "$(uname)" in
  Darwin) EXT="$HOME/Library/Application Support/@nimbalyst/electron/extensions" ;;
  *) EXT="${XDG_CONFIG_HOME:-$HOME/.config}/@nimbalyst/electron/extensions" ;;
esac
command -v npm >/dev/null 2>&1 || { echo "Install Node.js first."; exit 1; }
(cd "$SRC" && npm ci --silent && npm run build --silent >/dev/null)
mkdir -p "$EXT"
ln -sfn "$SRC" "$EXT/com.grtshw.github-activity"
echo "Installed. Quit Nimbalyst with Cmd+Q and reopen it, then click the GitHub logo in the left strip."
