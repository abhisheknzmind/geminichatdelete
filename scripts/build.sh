#!/usr/bin/env bash
# Packages the extension into dist/quick-delete-for-gemini-v<version>.zip,
# ready to upload to the Chrome Web Store.
set -euo pipefail

cd "$(dirname "$0")/.."

VERSION=$(python3 -c 'import json; print(json.load(open("manifest.json"))["version"])')
NAME="quick-delete-for-gemini-v${VERSION}"
OUT="dist/${NAME}.zip"

echo "Checking files…"
python3 -m json.tool manifest.json >/dev/null
python3 -m json.tool _locales/en/messages.json >/dev/null
if command -v node >/dev/null; then
  for f in src/shared/settings.js src/content/content.js src/options/options.js; do
    node --check "$f"
  done
fi
for f in icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png; do
  [[ -f "$f" ]] || { echo "Missing $f (run: python3 scripts/make_icons.py)"; exit 1; }
done

mkdir -p dist
rm -f "$OUT"
zip -qr "$OUT" manifest.json _locales icons src -x '*.DS_Store'

echo "Built $OUT ($(du -h "$OUT" | cut -f1))"
