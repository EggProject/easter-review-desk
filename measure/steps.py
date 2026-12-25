# Prints where the time of each failed test went, from the trace Playwright retained for it.
import json, pathlib, sys, zipfile

for archive in sorted(pathlib.Path(sys.argv[1]).rglob("trace.zip")):
    with zipfile.ZipFile(archive) as trace:
        if "test.trace" not in trace.namelist():
            continue
        events = [json.loads(line) for line in trace.read("test.trace").decode().splitlines() if line]
    before = {event["callId"]: event for event in events if event["type"] == "before"}
    ended = {event["callId"]: event["endTime"] for event in events if event["type"] == "after"}
    if not before:
        continue
    origin = min(event["startTime"] for event in before.values())
    print("STEPS " + archive.parent.name)
    for call, event in sorted(before.items(), key=lambda item: item[1]["startTime"]):
        end = ended.get(call)
        took = None if end is None else end - event["startTime"]
        if took is not None and took < 200:
            continue
        depth, parent = 0, event.get("parentId")
        while parent in before:
            depth, parent = depth + 1, before[parent].get("parentId")
        title = (event.get("title") or event.get("apiName") or event.get("method") or "?")[:110]
        print("  %7.0f ms  %8s  %s%s" % (event["startTime"] - origin, "running" if took is None else "%.0f ms" % took, "  " * depth, title))
