import { closeSplash } from "./close-splash.ts"
import { createCrumple } from "./crumple.ts"
import { simulate } from "./paper/simulate.ts"

// The one script of the splash. The page runs it, and a worker, which has no document, runs the same text to simulate.
if ("document" in globalThis) {
  const script = document.currentScript, splash = script?.parentElement, shadow = splash?.shadowRoot, root = document.getElementById("root")
  if (script && splash && shadow && root) void closeSplash(splash, shadow, root, createCrumple(splash, shadow, root, script.textContent))
} else {
  addEventListener("message", ({ data }: MessageEvent<unknown>) => {
    if (typeof data === "number") postMessage(simulate(data))
  })
}
