#!/bin/bash
# ./homebase demo --app: builds the app and opens it with invented data, beside the real one if that is running.
# Other demos can be open, from other folders. So it ends only the last one from this folder, and takes a free port.
set -e
cd "$(dirname "$0")/.."
echo "Building the window, which takes about half a minute."
shell/build.sh
[ -z "${HOMEBASE_HOME:-}" ] || { echo "Built. In a trial home nothing opens."; exit 0; }
here=$(pwd -P | sed 's/[][\.*^$+?(){}|]/\\&/g')  # pgrep reads a pattern, and a folder can be called "homebase (1)"
for last in $(pgrep -f "$here/build/.demo/Homebase.app/Contents/MacOS/Homebase --demo"); do kill "$last"; done
export HOMEBASE_PORT; HOMEBASE_PORT=$(/usr/bin/python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
open -n --env "HOMEBASE_PORT=$HOMEBASE_PORT" build/.demo/Homebase.app --args --demo
