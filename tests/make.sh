#!/bin/bash
# Builds a tool of the tests into build/, when it is missing or older than what it is made of. tests/make.sh snap: the app's engine without the app. tests/make.sh sharp: how sharp a picture is.
cd "$(dirname "$0")/.." && mkdir -p build || exit 1
case $1 in snap) made=(tests/snap.swift shell/Refusal.swift) how=-parse-as-library ;; sharp) made=(tests/sharp.swift) how="" ;; *) exit 2 ;; esac
for from in "${made[@]}"; do
  [ "build/$1" -nt "$from" ] || { swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.4" -o "build/$1.$$" $how "${made[@]}" && exec mv "build/$1.$$" "build/$1"; exit 1; }
done
