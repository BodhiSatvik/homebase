#!/bin/bash
# The app's own tests: builds it, and lets it press, drag and click in its real window with invented data (shell/SelfTest.swift).
# tests/shell.sh menu keys runs these parts alone; their names are in run() there, and one it doesn't have fails.
# The test app has a name and a port of its own, so nothing it remembers mixes with the installed one's, and two runs don't meet. Nothing shows on the screen.
renice -n 10 $$ > /dev/null  # the user's own apps go first: everything started from here inherits it
set -euo pipefail
cd "$(dirname "$0")/.."
export ONLY="$*"
name=local.homebase-app.selftest.$$ built=build/.demo/Homebase.app app=build/.demo/SelfTest.app page=build/outside
shell/build.sh
if [ "$(plutil -extract CFBundleIdentifier raw $built/Contents/Info.plist)" = local.homebase-app.demo ]
then echo "✓ a build that isn't installed has preferences of its own"
else echo "✗ a build that isn't installed has the wrong id"; exit 1; fi
rm -rf "$app" "$page" build/own && cp -R $built "$app" && mkdir -p "$page/all" && cp -R tests/local build/own  # a copy, because a page comes and goes in it
plutil -replace CFBundleIdentifier -string $name "$app/Contents/Info.plist"
codesign --force --sign - --identifier $name "$app" 2> /dev/null

# Stands in for other programs on this Mac, on any free port. /slow takes half a minute, like a picture from far away.
cat > "$page/index.html" <<'END'
<!doctype html><title>waiting</title><script>document.documentElement.className = localStorage.getItem('backlog-theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')</script>
<body style="height: 100vh" onclick="document.title = 'clicked'">Another page <img src="/slow">
END
cp "$page/index.html" "$page/all/graphs.html"
cp "$page/index.html" "$page/board"
echo '<!doctype html><title>late</title><link rel="stylesheet" href="/slow"><body style="background: #222">Words' > "$page/late.html"
(cd "$page" && exec /usr/bin/python3 -u -c '
import http.server, time
class Page(http.server.SimpleHTTPRequestHandler):
    extensions_map = {"": "text/html"}
    def do_GET(self):
        time.sleep({"/slow": 30, "/late.html": 2}.get(self.path, 0))
        super().do_GET()
http.server.test(Page, http.server.ThreadingHTTPServer, port=0, bind="127.0.0.1")') > "$page/log" 2>&1 & server=$!; disown
trap 'kill $server; defaults delete $name 2> /dev/null || true; rm -rf "$HOME/Library/Preferences/$name.plist" "$HOME/Library/WebKit/$name" "$HOME/Library/Caches/$name" "$HOME/Library/HTTPStorages/$name"' EXIT
until port=$(grep -oE 'port [0-9]+' "$page/log" | grep -oE '[0-9]+'); do kill -0 $server; sleep .1; done

free=$(/usr/bin/python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
export HOMEBASE_PORT=$free OUTSIDE="http://127.0.0.1:$port/" DEMO_BOARD=$port HOMEBASE_LOCAL="$PWD/build/own"
sed -i '' "s|http://127.0.0.1:9/all/graphs|${OUTSIDE}all/graphs.html|" build/own/pages/graphs/page.json
mkdir build/own/pages/slow build/own/pages/other
echo "{\"name\": \"Slow\", \"says\": \"A program that takes its time, and so does its save\", \"url\": \"${OUTSIDE}late.html\"}" > build/own/pages/slow/page.json
echo "{\"name\": \"Other\", \"says\": \"One that is opened once\", \"url\": \"$OUTSIDE\"}" > build/own/pages/other/page.json
printf 'import time\n\n\ndef add(app):\n    app.posts["/api/slow/save"] = lambda body: time.sleep(1.5)\n' > build/own/pages/slow/server.py
if said=$(ONLY=nonsense "$app/Contents/MacOS/Homebase" --demo --selftest 2>&1) || [[ $said != *"no part is called nonsense"* ]]
then echo "✗ a part that doesn't exist passes: $said"; exit 1
else echo "✓ a part that doesn't exist fails, by name"; fi
"$app/Contents/MacOS/Homebase" --demo --selftest
