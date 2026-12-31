import { inspect, isDeepStrictEqual } from "node:util"
import type { Frame, Locator, Page } from "@playwright/test"

interface Panel {
  evaluate(expression: string): Promise<unknown>
}

// Runs in the observed document, including a panel attached through CDP.
function changes() {
  let pending = Promise.withResolvers<undefined>()
  const changed = () => { pending.resolve(undefined) }
  const controller = new AbortController()
  const options = { capture: true, signal: controller.signal }
  for (const event of ["resize", "scroll", "focus", "blur", "online", "load", "loadedmetadata",
    "loadeddata", "play", "timeupdate", "seeking", "seeked", "transitionend", "message", "input",
    "selectionchange", "pointerdown", "pointercancel", "overlay-drawn", "capture-progress", "frame-presented"]) {
    window.addEventListener(event, changed, options)
  }
  window.visualViewport?.addEventListener("resize", changed, options)
  const resize = new ResizeObserver(changed)
  resize.observe(document.documentElement)
  const mutation = new MutationObserver(changed)
  const observe = { subtree: true, attributes: true, childList: true, characterData: true }
  mutation.observe(document, observe)
  const trace: unknown = "frameTrace" in window ? window.frameTrace : undefined
  if (trace && typeof trace === "object" && "layer" in trace && trace.layer instanceof ShadowRoot) {
    mutation.observe(trace.layer, observe)
  }
  return {
    async next() {
      await pending.promise
      pending = Promise.withResolvers<undefined>()
    },
    close() {
      controller.abort()
      mutation.disconnect()
      resize.disconnect()
    },
  }
}

function describe(error: unknown) {
  return error instanceof Error ? error.message : inspect(error)
}

export async function withRelease<T>(run: () => Promise<T>, release: () => Promise<unknown>): Promise<T> {
  let result: T
  try {
    result = await run()
  } catch (error) {
    try {
      await release()
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], `${describe(error)}. Cleanup failed: ${describe(cleanup)}`, { cause: error })
    }
    throw error
  }
  await release()
  return result
}

async function subscribe(target: Page | Frame | Locator | Panel) {
  if ("evaluateHandle" in target) {
    const handle = "contentFrame" in target
      ? await target.evaluateHandle(changes)
      : await target.evaluateHandle(changes)
    return {
      next: () => handle.evaluate(events => events.next()),
      close: () => withRelease(
        () => handle.evaluate(events => { events.close() }),
        () => handle.dispose(),
      ),
    }
  }
  const key = `globalThis["${crypto.randomUUID()}"]`
  await target.evaluate(`${key} = (${changes.toString()})(); true`)
  return {
    next: () => target.evaluate(`${key}.next()`),
    close: () => target.evaluate(`${key}.close(); delete ${key}`),
  }
}

// Chrome routes input by the frame on screen, and a missed pointer stays missed until it moves again.
export async function hoverTarget(target: Locator) {
  do {
    await target.hover()
  } while (!await target.evaluate((element) => element.matches(":hover")))
}

// Subscribe before reading so a change during an asynchronous read is retained.
export async function rendered<T>(
  target: Page | Frame | Locator | Panel,
  read: () => T | Promise<T>,
  ready: (value: T) => boolean,
): Promise<T> {
  let last: { value: T } | undefined
  try {
    const events = await subscribe(target)
    return await withRelease(async () => {
      for (;;) {
        const value = await read()
        last = { value }
        if (ready(value)) return value
        await events.next()
      }
    }, events.close)
  } catch (cause) {
    const detail = describe(cause)
    throw new Error(`${detail}. Last observed value: ${last ? inspect(last.value) : "<no sample>"}`, { cause })
  }
}

export function matches(expected: unknown) {
  return (value: unknown) => isDeepStrictEqual(value, expected)
}

export function contains(text: string) {
  return (value: unknown) => typeof value === "string" ? value.includes(text) :
    Array.isArray(value) && value.includes(text)
}
