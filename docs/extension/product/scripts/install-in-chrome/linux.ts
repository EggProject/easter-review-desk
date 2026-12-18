import { execFileSync } from "node:child_process"

export function desktopClick(label: string) {
  execFileSync("python3", ["-c", `
import pyatspi as ax, subprocess, sys, time
desktop = ax.Registry.getDesktop(0)
label = sys.argv[1]
def matches(node):
    return node.name.splitlines()[:1] == [label] and node.getState().contains(ax.STATE_ENABLED)
for attempt in range(50):
    node = ax.findDescendant(desktop, matches)
    if node:
        x, y, w, h = node.queryComponent().getExtents(ax.DESKTOP_COORDS)
        if w > 0 and h > 0:
            subprocess.run(["xdotool", "mousemove", str(x+w//2), str(y+h//2), "click", "1"], check=True)
            sys.exit(0)
    time.sleep(.15)
raise RuntimeError("Missing enabled desktop control " + label)
`, label], { timeout: 20000 })
}

export function chooseLinuxFolder(folder: string) {
  execFileSync("xdotool", ["search", "--sync", "--onlyvisible", "--name", "Select the extension directory", "windowfocus"], { timeout: 10000 })
  execFileSync("xdotool", ["sleep", "0.4", "key", "alt+Home", "sleep", "0.3", "key", "ctrl+l", "sleep", "0.2", "type", "--delay", "10", folder])
  execFileSync("xdotool", ["sleep", "0.4", "key", "Return", "sleep", "0.6", "key", "Return"])
}
