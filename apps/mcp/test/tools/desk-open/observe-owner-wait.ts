import { AsyncLocalStorage } from "node:async_hooks"
import { vi } from "vitest"
import type { openDeskWindow } from "../../../src/window/control/open.ts"

export async function observeOwnerWait(test: (observation: {
  open: typeof openDeskWindow
  watching: Promise<undefined>
  retry: Promise<never>
}) => Promise<void>) {
  const opening = new AsyncLocalStorage<boolean>()
  const watching = Promise.withResolvers<undefined>()
  const retry = Promise.withResolvers<never>()
  const rejectTimer = (timer: string): never => {
    const error = new Error(`Owner wait registered a retry timer: ${timer}`)
    retry.reject(error)
    throw error
  }
  const { setTimeout, setInterval } = globalThis
  const timeout = vi.spyOn(globalThis, "setTimeout").mockImplementation((...args) =>
    opening.getStore() ? rejectTimer("setTimeout") : setTimeout(...args))
  const interval = vi.spyOn(globalThis, "setInterval").mockImplementation((...args) =>
    opening.getStore() ? rejectTimer("setInterval") : setInterval(...args))

  // Bun's named built-in exports do not follow changes to the default export.
  const timers = vi.doMock(import("node:timers/promises"), async (importOriginal) => {
    const original = await importOriginal()
    const observed = {
      ...original,
      setTimeout: () => rejectTimer("node:timers/promises setTimeout"),
      setInterval: () => rejectTimer("node:timers/promises setInterval"),
      scheduler: {
        yield: original.scheduler.yield.bind(original.scheduler),
        wait: () => rejectTimer("node:timers/promises scheduler.wait"),
      },
    }
    return { ...observed, default: observed }
  })

  const events = vi.doMock(import("node:events"), async (importOriginal) => {
    const original = await importOriginal()
    const on: typeof original.on = (emitter, event, options) => {
      if (emitter instanceof original.EventEmitter) {
        const changes = original.on(emitter, event, options)
        if (event !== "change" || !opening.getStore()) return changes
        const next = changes.next.bind(changes)
        // The first pull follows consumption of the second knock's reply.
        changes.next = () => {
          const pending = next()
          watching.resolve(undefined)
          return pending
        }
        return changes
      }
      return original.on(emitter, String(event), options)
    }
    return { ...original, on }
  })

  try {
    const window = await import("../../../src/window/control/open.ts")
    await test({
      open: (options) => opening.run(true, window.openDeskWindow, options),
      watching: watching.promise,
      retry: retry.promise,
    })
  } finally {
    events[Symbol.dispose]()
    timers[Symbol.dispose]()
    interval.mockRestore()
    timeout.mockRestore()
  }
}
