#!/bin/bash
# Every test there is, one line per suite: did it pass, how many passed of how many there are, and how long it took. Fails if any did, or if one didn't run.
# With names only those: tests/all.sh home quick takes these files of tests/e2e, and window the app's own (tests/shell.sh). Without Node 20 the page tests aren't run, and it ends with 3.
# Works from any worktree, and several can run at once: each has its own free ports, its own temporary folder and its own build/. Nothing of the user's is touched.
renice -n 10 $$ > /dev/null  # the user's own apps go first: everything started from here inherits it
cd "$(dirname "$0")/.." && mkdir -p build || exit 1
failed=0 running=() pages=() suites="python javascript e2e shell"
[ $# = 0 ] || suites=""
for one in "$@"; do
  if [ "$one" = window ]; then suites+=" shell"
  elif [ -f "tests/e2e/$one.test.mjs" ]; then suites+=" e2e" pages+=("tests/e2e/$one.test.mjs")
  else echo "There are no tests called $one. The names are window $(basename -s .test.mjs tests/e2e/*.test.mjs | xargs)"; exit 2; fi
done
has() { [[ $suites == *$1* ]]; }
if has e2e && ! [ "$(node --version 2> /dev/null | grep -oE '[0-9]+' | head -1)" -ge 20 ] 2> /dev/null; then
  echo "The page tests need Node 20, which isn’t on this Mac, so they didn’t run."
  suites=${suites//e2e/} suites=${suites//javascript/} lacks=3
fi
export TMPDIR; TMPDIR="$(mktemp -d "${TMPDIR:-/tmp}/homebase-tests.XXXXXX")/"
set -m  # each suite is a process group of its own, so an interrupted run takes all of it down
end() { trap - EXIT INT TERM HUP; for one in "${running[@]}"; do kill -TERM -- "-$one" 2>/dev/null; done; wait 2>/dev/null; rm -rf "$TMPDIR" $turn; exit "$1"; }
trap 'end $failed' EXIT
trap 'echo "interrupted"; end 130' INT TERM HUP

turn=""  # two full runs at once is what this Mac takes: a third, from whatever worktree, waits here
while [ -z "$turn$*" ]; do
  for one in /tmp/homebase-tests-1 /tmp/homebase-tests-2; do
    if mkdir "$one" 2> /dev/null; then turn=$one; echo $$ > "$one/pid"; break; fi
    owner=$(cat "$one/pid" 2> /dev/null) && ! kill -0 "$owner" 2> /dev/null && rm -rf "$one"  # left by a run that was killed
  done
  [ -n "$turn" ] || sleep 1
done

start() {  # name, command … ; all of them run side by side
  local name=$1; shift
  { { SECONDS=0; "$@" > "build/$name.log" 2>&1 < /dev/null; echo "$? $SECONDS" > "$TMPDIR$name"; } & running+=($!); } 2> /dev/null  # bash itself grumbles here on a busy Mac
}
report() {  # name, how many tests are written, awk that prints how many passed and how many it knows of
  local name=$1 written=$2 log="build/$1.log" code took passed known
  wait "${running[0]}"; running=("${running[@]:1}")  # in the order they were started
  read -r code took < "$TMPDIR$name"
  read -r passed known <<< "$(awk "$3" "$log")"
  [ "$known" -gt "$written" ] && written=$known  # a test written once can run for each of a list
  if [ "$code" = 0 ] && [ "$passed" = "$written" ]; then echo "✓ $name: $passed of $written passed, $took s"
  else failed=1; echo "✗ $name: $passed of $written passed, $took s. The full log is $PWD/$log"; { sed -n '/failing tests:/,$p' "$log" | grep . || grep -E '^(✗|FAIL:|ERROR:|[A-Za-z.]*(Error|Exception):)' "$log" || tail -20 "$log"; } | head -20; fi
}
written() { cat "$@" | grep -cE "^( *def test_|(for .*)?test\()"; }
NODE='NF == 3 && $2 == "pass" { n = $3 } NF == 3 && $2 == "tests" { all = $3 } END { print n + 0, all + 0 }'
PYTHON='/^Ran [0-9]+ test/ { n = all = $2 } /^(OK|FAILED)/ { while (match($0, /=[0-9]+/)) { n -= substr($0, RSTART + 1, RLENGTH - 1); $0 = substr($0, RSTART + RLENGTH) } } END { print n + 0, all + 0 }'
MARKS='/^✓/ { n++ } /^✗/ { bad++ } END { print n + 0, n + bad }'  # a line with ✓ or ✗ for each check

real=build/backlog/node_modules/.bin/backlog  # test_board holds the stand-in for Backlog.md to the real one where npm install --prefix build/backlog backlog.md@2.1.1 has brought it
[ -x $real ] && export BACKLOG_REAL="${BACKLOG_REAL:-$PWD/$real}"
has python && start python /usr/bin/python3 -m unittest discover -s tests
has javascript && start javascript node --test --test-reporter=spec tests/js/*.test.mjs
has e2e && start e2e tests/e2e.sh $(basename -s .test.mjs "${pages[@]}" 2> /dev/null)
has shell && start shell tests/shell.sh
has python && report python "$(written tests/test_*.py)" "$PYTHON"
has javascript && report javascript "$(written tests/js/*.mjs)" "$NODE"
[ ${#pages[@]} -gt 0 ] || pages=(tests/e2e/*.test.mjs)
has e2e && report e2e "$(written "${pages[@]}")" "$NODE"
has shell && report shell 1 "$MARKS"
[ $failed = 1 ] || failed=${lacks:-0}
exit $failed
