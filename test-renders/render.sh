#!/usr/bin/env bash
# Render symbols plugin test images using the genart CLI.
# Usage: bash test-renders/render.sh

set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"

CLI="${GENART_CLI:-node $HOME/genart-dev/cli/dist/index.js}"

echo "Rendering symbol-layer..."
$CLI render "$DIR/symbol-layer.genart" -o "$DIR/symbol-layer.png"

echo "Done. Output in $DIR/"
