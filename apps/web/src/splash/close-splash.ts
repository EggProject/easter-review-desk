import type { Crumple } from "./crumple.ts"

const isEndless = (animation: Animation) => animation.effect?.getTiming().iterations === Infinity
// Changing to reduced motion cancels the running animations.
const finish = (animations: Animation[]) => Promise.allSettled(animations.map(animation => animation.finished))

// The end of the splash. The application sends `app-ready` to #splash, `splash-removed` on the document marks the end.
export async function closeSplash(splash: HTMLElement, shadow: ShadowRoot, root: HTMLElement, crumple: Crumple) {
  root.inert = true
  // Inert controls cannot take focus, but shortcuts also listen on window.
  // Stop delivery to the app without cancelling the browser's default commands.
  const blockShortcuts = (event: KeyboardEvent) => { event.stopImmediatePropagation() }
  addEventListener("keydown", blockShortcuts, true)
  await new Promise(resolve => { splash.addEventListener("app-ready", resolve, { once: true }) })
  try {
    await finish(shadow.getAnimations().filter(animation => !isEndless(animation)))
    if (await crumple.takeOver()) await crumple.play()
    else {
      splash.toggleAttribute("data-closing", true)
      await finish(splash.getAnimations())
    }
  } finally {
    splash.remove()
    crumple.release()
    removeEventListener("keydown", blockShortcuts, true)
    root.inert = false
    document.dispatchEvent(new Event("splash-removed"))
  }
}
