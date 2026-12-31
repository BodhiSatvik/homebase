#!/bin/bash
# Builds the app with the Command Line Tools alone. `build.sh install` puts it in ~/Applications, and there is no other copy of it for Spotlight to find.
# Any other build is for a demo or a test and lies in build/.demo, a hidden folder, which Spotlight leaves out. It has an id of its own, so it keeps its own preferences and never answers for the real app.
# It is signed ad hoc, because a stranger has no certificate. macOS then asks for the calendar again after each build, and only a change in this folder needs one.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$(dirname "$here")"; cd "$root"
ask() { /usr/bin/python3 -m hb.config "$@"; }  # it answers with name, id, port and into, the folder the app goes to, and ends this with a sentence when another program's app is there
names="$(ask "${1:-demo}")"; eval "$names"
app="$root/build/$name.app"; [ "${1:-}" = install ] || app="$root/build/.demo/Homebase.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.4" -o "$app/Contents/MacOS/Homebase" "$here"/*.swift
sed -e "s|@NAME@|$name|" -e "s|@ID@|$id|" -e "s|@PORT@|$port|" -e "s|@DAY@|$(date +%Y.%-m.%-d)|" -e "s|@TIME@|$(date +%H%M)|" "$here/Info.plist" > "$app/Contents/Info.plist"
plutil -replace HomebaseFolder -string "$root" "$app/Contents/Info.plist"  # not by sed: a folder's name can hold any sign
[ -f "$here/Homebase.icns" ] && cp "$here/Homebase.icns" "$app/Contents/Resources/"
codesign --force --sign - --identifier "$id" "$app"
if [ "${1:-}" = install ]; then
  ask install > /dev/null  # once more, because the compiler takes its time
  mkdir -p "$into"
  rm -rf "$into/$name.app"
  mv "$app" "$into/"
  echo "Installed $into/$name.app"
fi
