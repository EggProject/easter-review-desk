import { expect, type Page, type Route } from "@playwright/test"
import { withRelease } from "../../../src/browser/rendered.ts"

// Installed before the parser starts. Inspect the first frame with a body, before Chrome paints it.
export function recordFirstFrame() {
  const observer = new MutationObserver(() => {
    if (!document.querySelector("body")) return
    observer.disconnect()
    requestAnimationFrame(() => {
      const splash = document.getElementById("splash")
      if (!splash) return
      const { x, y, width, height } = splash.getBoundingClientRect()
      if (x === 0 && y === 0 && width === innerWidth && height === innerHeight &&
          document.elementFromPoint(0, 0) === splash && getComputedStyle(splash).opacity === "1" &&
          getComputedStyle(splash).backgroundColor === "rgb(17, 17, 20)") {
        performance.mark("splash-first-frame")
      }
    })
  })
  observer.observe(document, { childList: true, subtree: true })
}

interface Startup {
  pause: boolean
  screen: string
}

export async function beforeSnapshot(page: Page, url: string, startup: Startup) {
  const held = Promise.withResolvers<Route>()
  await page.route(new URL("/api/events", url).href, route => { held.resolve(route) })
  await page.goto(url)
  const stream = await held.promise
  return withRelease(async () => {
    await expect(page.locator("#root")).toBeEmpty()
    await expect(page.locator("#splash")).toBeVisible()
    return page.evaluateHandle(watchSplash, startup)
  }, () => stream.continue())
}

// Hold handles to the original animations and nodes, including ones no longer in the document.
export async function watchSplash({ pause, screen }: Startup) {
  if (document.readyState === "loading") {
    await new Promise(resolve => {
      document.addEventListener("readystatechange", resolve, { once: true })
    })
  }
  const splash = document.getElementById("splash")
  const shadow = splash?.shadowRoot
  const style = shadow?.querySelector("style")
  const script = splash?.querySelector("script")
  if (!splash || !shadow || !style || !script) throw new Error("Missing startup layer")
  const animations = shadow.getAnimations()
  const opening = animations.filter(animation => animation.effect?.getTiming().iterations !== Infinity)
  const repeating = animations.filter(animation => animation.effect?.getTiming().iterations === Infinity)
  if (pause) {
    // Let even a busy Chrome render the first screen before the real opening can finish.
    for (const animation of animations) animation.pause()
  }
  const events: string[] = []
  function recordCoveredFocus() {
    if (splash?.isConnected) events.push("focus-before-removal")
  }
  document.addEventListener("focusin", recordCoveredFocus)
  const opened = Promise.all(opening.map(animation => animation.finished)).then(() => {
    if (opening.length) events.push("opened")
    return repeating.map(animation => ({
      running: animation.playState === "running" && animation.effect?.getComputedTiming().progress != null,
      name: animation instanceof CSSAnimation ? animation.animationName : null,
    }))
  })
  const ready = new Promise<boolean>(resolve => {
    splash.addEventListener("app-ready", () => {
      events.push("ready")
      const view = document.querySelector(screen)
      resolve(Boolean(view?.getClientRects().length) && getComputedStyle(splash).opacity === "1")
    }, { once: true })
  })
  const removed = new Promise<string[]>(resolve => {
    const observer = new MutationObserver(() => {
      if (!splash.isConnected) {
        observer.disconnect()
        document.removeEventListener("focusin", recordCoveredFocus)
        if (!style.isConnected && !script.isConnected) events.push("removed")
        resolve(events)
        return
      }
      for (const fade of splash.getAnimations()) {
        events.push("fading")
        void fade.finished.then(() => {
          if (splash.isConnected && getComputedStyle(splash).opacity === "0") events.push("faded")
        })
      }
    })
    observer.observe(splash, { attributes: true, attributeFilter: ["data-closing"] })
    observer.observe(document.body, { childList: true })
  })
  return {
    ready, opened, removed, count: animations.length,
    openingEnd: Math.max(...opening.map(animation => Number(animation.effect?.getComputedTiming().endTime))),
    resume() { for (const animation of animations) animation.play() },
  }
}
