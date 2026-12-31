#!/usr/bin/python3
"""Stands in for Claude Code, so that no test of what asks it (hb/claude.py) costs anything. FAKE_CLAUDE names a JSON file with what it says: {result, opened: {address: the code its server gives, or null when there is no such server}},
and for some more of the last event, such as `subtype`, or `structured_output` for the daily tidy-up. What it was given stands beside that file afterwards, as <file>.got. The events have the shape of the real ones, seen with 2.1.353."""
import json
import os
import sys
from pathlib import Path

if __name__ == "__main__":
    file = Path(os.environ["FAKE_CLAUDE"])
    said = {"type": "result", "subtype": "success", "is_error": False, "total_cost_usd": .1174, **json.loads(file.read_text())}
    Path(f"{file}.got").write_text(json.dumps({"flags": sys.argv[1:], "words": sys.stdin.read(), "env": dict(os.environ), "here": os.listdir(".")}))
    if "stderr" in said:  # it doesn't even begin
        sys.exit(said["stderr"])
    say = lambda **event: print(json.dumps(event, ensure_ascii=False))
    if "stream-json" not in sys.argv:  # only the last event
        say(**said)
        sys.exit()
    say(type="system", subtype="init", tools=["WebFetch", "WebSearch"], mcp_servers=[])
    say(type="user", message={"content": [{"type": "tool_result", "content": "Web search results"}]}, tool_use_result={"query": "x", "results": [{"content": [{"title": "Found", "url": "https://example.com/found"}]}]})
    for url, code in said.pop("opened", {}).items():
        say(type="assistant", message={"content": [{"type": "tool_use", "name": "WebFetch", "input": {"url": url, "prompt": "What is it?"}}]})
        text = {301: "REDIRECT DETECTED: The URL redirects to a location that was not fetched automatically.", 404: "The server returned HTTP 404 Not Found."}.get(code, "A page.") + said.get("page", "")
        say(type="user", message={"content": [{"type": "tool_result", "content": text}]}, tool_use_result={"bytes": 99, "code": code, "codeText": "OK", "result": text, "durationMs": 9, "url": url} if code else "Error: getaddrinfo ENOTFOUND")
    print("a line that is no event")
    say(**said)
