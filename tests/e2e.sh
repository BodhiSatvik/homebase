#!/bin/bash
# The end-to-end tests alone: real clicks and keys in the app's own engine, on invented data. tests/e2e.sh [page …], as in tests/e2e.sh home quick
# Leaves pictures in build/shots and times in build/e2e.json.
renice -n 10 $$ > /dev/null  # the user's own apps go first: everything started from here inherits it
cd "$(dirname "$0")/.." && mkdir -p build/shots || exit 1
turn=""; trap '[ -n "$turn" ] && rm -rf "$turn"' EXIT  # three runs at once is what this Mac takes, whatever worktree they come from
while [ -z "$turn" ]; do
  for one in /tmp/homebase-e2e-1 /tmp/homebase-e2e-2 /tmp/homebase-e2e-3; do
    if mkdir "$one" 2> /dev/null; then turn=$one; echo $$ > "$one/pid"; break; fi
    owner=$(cat "$one/pid" 2> /dev/null) && ! kill -0 "$owner" 2> /dev/null && rm -rf "$one"  # left by a run that was killed
  done
  [ -n "$turn" ] || sleep 1
done
tests/make.sh snap && tests/make.sh sharp || exit 1
files=(tests/e2e/*.test.mjs)
if [ $# -gt 0 ]; then files=("${@/#/tests/e2e/}"); files=("${files[@]/%/.test.mjs}"); else rm -f build/shots/*.png; fi
rm -rf build/e2e
node --test --test-concurrency="${AT_ONCE:-3}" --test-reporter="${REPORTER:-spec}" "${files[@]}"; code=$?
node -e '
  const fs = require("fs"), all = fs.readdirSync("build/e2e").map(f => JSON.parse(fs.readFileSync("build/e2e/" + f)));
  const middle = list => list.sort((a, b) => a - b)[list.length >> 1], sum = key => { const by = {}; for (const one of all) for (const [k, v] of Object.entries(one[key])) (by[k] ??= []).push(...v); return Object.fromEntries(Object.entries(by).sort().map(([k, v]) => [k, {ms: Math.round(middle(v)), most: Math.round(Math.max(...v)), n: v.length}])); };
  fs.writeFileSync("build/e2e.json", JSON.stringify({at: new Date().toISOString(), load: require("os").loadavg()[0], first: sum("first"), ready: sum("ready"), switch: sum("switch"), gets: sum("gets"), errors: all.flatMap(x => x.errors)}, null, 1));'
exit $code
