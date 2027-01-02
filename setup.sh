#!/usr/bin/env bash
# ZAM Video setup for macOS and Linux. Installs only what is missing, then prepares the user's video folder.
#   bash setup.sh
# The folder is "Zam-3d-Video-Maker-Cloud-Skill-Folder" on the Desktop; another one as the first word: bash setup.sh ~/my-videos
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
folder="${1:-$HOME/Desktop/Zam-3d-Video-Maker-Cloud-Skill-Folder}"

install() {  # name, brew name, apt / dnf names
  echo "Installing $1 ..."
  if command -v brew >/dev/null; then brew install "$2"
  elif command -v apt-get >/dev/null; then sudo apt-get update && sudo apt-get install -y $3
  elif command -v dnf >/dev/null; then sudo dnf install -y $3
  else echo "Please install $1 yourself, then run setup again."; exit 1; fi
}
node_ok() { command -v node >/dev/null && [ "$(node --version | sed 's/^v\([0-9]*\).*/\1/')" -ge 20 ]; }
python_ok() { command -v python3 >/dev/null && python3 -c 'import sys, venv, ensurepip; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; }
ffmpeg_ok() { command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null; }
# First say what is there and what will be installed, then install only that.
echo "Programs on this computer:"
say() { if "$1"; then echo "  OK       $2"; else echo "  MISSING  $2: will be installed now"; fi; }
say python_ok "Python 3.10 or newer"; say node_ok "Node.js 20 or newer"; say ffmpeg_ok "FFmpeg"
python_ok || install "Python 3" python@3.12 "python3 python3-venv"
node_ok || install "Node.js" node "nodejs npm"
ffmpeg_ok || install "FFmpeg" ffmpeg ffmpeg
node_ok || { echo "Node.js here is too old. Install version 20 or newer from https://nodejs.org, then run setup again."; exit 1; }
python_ok || { echo "Python here is too old or has no venv. Install Python 3.12 from https://python.org, then run setup again."; exit 1; }

"$here/.venv/bin/python" -c 1 2>/dev/null || rm -rf "$here/.venv"  # its Python was removed or renewed
[ -x "$here/.venv/bin/python" ] || python3 -m venv "$here/.venv"
"$here/.venv/bin/python" -m pip install --quiet --disable-pip-version-check -r "$here/requirements.txt"
( cd "$here/renderer"
  [ -d node_modules/remotion ] || npm ci --no-audit --no-fund
  node render.mjs --browser )
chmod +x "$here/zam"
"$here/zam" setup --folder "$folder" || echo "If a line above says MISSING, run setup again. Otherwise only the keys are left: open $folder/.env, write your keys after the = sign (ElevenLabs and Pixabay are enough), save."
echo "Then open Claude Code in $folder, start a new chat and say what your video is about."
