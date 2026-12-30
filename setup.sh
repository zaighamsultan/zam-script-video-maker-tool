#!/usr/bin/env bash
# ZAM Video setup for macOS and Linux. Installs only what is missing, then prepares the user's video folder.
#   bash setup.sh ~/Videos/zam
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
folder="${1:-$PWD}"

install() {  # name, brew name, apt / dnf names
  echo "Installing $1 ..."
  if command -v brew >/dev/null; then brew install "$2"
  elif command -v apt-get >/dev/null; then sudo apt-get update && sudo apt-get install -y $3
  elif command -v dnf >/dev/null; then sudo dnf install -y $3
  else echo "Please install $1 yourself, then run setup again."; exit 1; fi
}
command -v node >/dev/null || install "Node.js" node "nodejs npm"
command -v ffmpeg >/dev/null || install "FFmpeg" ffmpeg ffmpeg
command -v python3 >/dev/null || install "Python 3" python@3.12 "python3 python3-venv"

[ -x "$here/.venv/bin/python" ] || python3 -m venv "$here/.venv"
"$here/.venv/bin/python" -m pip install --quiet --disable-pip-version-check -r "$here/requirements.txt"
( cd "$here/renderer"
  [ -d node_modules/remotion ] || npm ci --no-audit --no-fund
  node render.mjs --browser )
chmod +x "$here/zam"
"$here/zam" setup --folder "$folder" || echo "If a line above says MISSING, run setup again. Otherwise only the keys are left: open $folder/.env, write your keys after the = sign (ElevenLabs and Pixabay are enough), save."
echo "Then open Claude Code in $folder, start a new chat and say what your video is about."
