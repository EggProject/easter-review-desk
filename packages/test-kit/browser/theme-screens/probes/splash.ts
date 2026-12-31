import { expect, type JSHandle, type Page, type Route } from "@playwright/test"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"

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

// What the crumple leaves in the timeline of the page.
export const workerStarted = "splash-worker-started", workerStopped = "splash-worker-stopped", paperReady = "splash-paper-ready"

// Installed before the parser starts, because the splash starts its worker while the page is parsed. Unless the real
// worker simulates, the paper is ready when the test hands it over.
export function markCrumple({ marks: [started, stopped, ready], simulates }: { marks: readonly [string, string, string], simulates: boolean }) {
  window.Worker = class extends Worker {
    constructor(address: string | URL) {
      super(simulates ? address : "data:text/javascript,")
      performance.mark(started)
    }
    override postMessage(message: unknown) {
      if (simulates) super.postMessage(message)
      else addEventListener("splash-paper", event => {
        const data: unknown = event instanceof CustomEvent ? event.detail : undefined
        this.dispatchEvent(new MessageEvent("message", { data }))
      }, { once: true })
    }
    override terminate() {
      super.terminate()
      performance.mark(stopped)
    }
  }
  // The paper gets its context and its first frame in one task, so whoever waits for this mark finds it ready.
  const getContext: unknown = Reflect.get(HTMLCanvasElement.prototype, "getContext")
  if (typeof getContext !== "function") throw new Error("Missing canvas")
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    value: new Proxy(getContext, {
      apply(target, canvas, options: unknown[]): unknown {
        if (options[0] === "webgl2") performance.mark(ready)
        return Reflect.apply(target, canvas, options)
      },
    }),
  })
}

// What the worker of the build makes of a sheet with this ratio. The script runs as in the page.
export async function simulatePaper({ index, aspect }: { index: string, aspect: number }) {
  const script = new DOMParser().parseFromString(index, "text/html").querySelector("#splash > script")?.textContent
  if (!script) throw new Error("Missing splash script")
  const address = URL.createObjectURL(new Blob([script], { type: "text/javascript" })), worker = new Worker(address)
  try {
    return await new Promise<unknown>((resolve, reject) => {
      worker.onmessage = ({ data }) => { resolve(data) }
      worker.onerror = reject
      worker.postMessage(aspect)
    })
  } finally {
    worker.terminate()
    URL.revokeObjectURL(address)
  }
}

export async function handOverPaper(page: Page, sheet: unknown) {
  await page.evaluate(sheet => { dispatchEvent(new CustomEvent("splash-paper", { detail: sheet })) }, sheet)
  await waitForMark(page, paperReady)
}

export function waitForMark(page: Page, name: string) {
  return page.evaluate(name => new Promise<number>(resolve => {
    new PerformanceObserver((list, observer) => {
      const [mark] = list.getEntriesByName(name)
      if (!mark) return
      observer.disconnect()
      resolve(mark.startTime)
    }).observe({ type: "mark", buffered: true })
  }), name)
}

// Installed before the parser starts. The second print on the paper waits until the window has a new size.
export function pauseSecondPrint(name: string) {
  let prints = 0
  window.Image = class extends Image {
    override async decode() {
      if (++prints === 2) {
        const resized = new Promise(resolve => { addEventListener("resize", resolve, { once: true }) })
        performance.mark(name)
        await resized
      }
      await super.decode()
    }
  }
}

// The crumple plays from the timestamps of its frames. From its first picture on this keeps the frames back, so a test
// chooses the moments that are on the screen. The first one only starts the play.
export function holdFrames() {
  const nextFrame = window.requestAnimationFrame.bind(window), waiting: FrameRequestCallback[] = []
  window.requestAnimationFrame = callback => document.querySelector("body > canvas") ? waiting.push(callback) : nextFrame(callback)
  return {
    async show(milliseconds: number) {
      for (const callback of waiting.splice(0)) callback(milliseconds)
      // The picture is on the screen when the second frame starts.
      for (let frame = 0; frame < 2; frame++) await new Promise(resolve => nextFrame(resolve))
    },
  }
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
  let started = () => {}
  const crumpling = new Promise<void>(resolve => { started = resolve })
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
  const observer = new MutationObserver(records => {
    if (records.some(record => [...record.addedNodes].some(node => node.nodeName === "CANVAS"))) {
      events.push("crumpling")
      started()
    }
    if (!records.some(record => record.type === "attributes")) return
    for (const fade of splash.getAnimations()) {
      events.push("fading")
      void fade.finished.then(() => {
        if (splash.isConnected && getComputedStyle(splash).opacity === "0") events.push("faded")
      })
    }
  })
  observer.observe(splash, { attributes: true, attributeFilter: ["data-closing"] })
  observer.observe(document.body, { childList: true })
  const removed = new Promise<string[]>(resolve => {
    document.addEventListener("splash-removed", () => {
      observer.disconnect()
      document.removeEventListener("focusin", recordCoveredFocus)
      const root = document.getElementById("root")
      const left = [splash, style, script].some(node => node.isConnected) || document.querySelector("canvas") !== null
      events.push(left || root?.inert !== false || root.style.transform ? "left-behind" : "removed")
      resolve(events)
    })
  })
  return {
    ready, opened, crumpling, removed, events, count: animations.length,
    openingEnd: Math.max(...opening.map(animation => Number(animation.effect?.getComputedTiming().endTime))),
    resume() { for (const animation of animations) animation.play() },
    // Ends the opening and holds the gold line at a share of its loop.
    holdLine(position: number) {
      for (const animation of opening) animation.finish()
      for (const animation of repeating) {
        const { delay = 0, duration } = animation.effect?.getTiming() ?? {}
        animation.pause()
        animation.currentTime = delay + position * Number(duration)
      }
    },
  }
}

// One test plays every frame. The others draw a few moments, because without a graphics card one lit picture takes seconds.
export async function playMoments(probe: JSHandle<Awaited<ReturnType<typeof watchSplash>>>, frames: JSHandle<ReturnType<typeof holdFrames>>, moments: readonly number[]) {
  await probe.evaluate(state => state.crumpling)
  for (const milliseconds of moments) await frames.evaluate((state, milliseconds) => state.show(milliseconds), milliseconds)
}
