import type { EventEmitter, OnOptions } from "node:events"
import { vi } from "vitest"
import type { openDeskWindow } from "../../../src/window/control/open.ts"

export async function observeOwnerWait(test: (observation: {
  open: typeof openDeskWindow
  watching: Promise<undefined>
  retry: Promise<never>
}) => Promise<void>) {
  let opening = false
  const watching = Promise.withResolvers<undefined>()
  const retry = Promise.withResolvers<never>()
  const rejectTimer = (timer: string): never => {
    const error = new Error(`Owner wait registered a retry timer: ${timer}`)
    retry.reject(error)
    throw error
  }
  const { setTimeout, setInterval, setImmediate } = globalThis
  const sleep = Bun.sleep
  using timeout = vi.spyOn(globalThis, "setTimeout")
  timeout.mockImplementation((...args) => opening ? rejectTimer("setTimeout") : setTimeout(...args))
  using interval = vi.spyOn(globalThis, "setInterval")
  interval.mockImplementation((...args) => opening ? rejectTimer("setInterval") : setInterval(...args))
  using immediate = vi.spyOn(globalThis, "setImmediate")
  immediate.mockImplementation((...args) => opening ? rejectTimer("setImmediate") : setImmediate(...args))
  using bunSleep = vi.spyOn(Bun, "sleep")
  bunSleep.mockImplementation((delay) => opening ? rejectTimer("Bun.sleep") : sleep(delay))

  using mocks = new DisposableStack()
  // Bun's named built-in exports do not follow changes to the default export.
  mocks.use(vi.doMock("node:timers", async (importOriginal) => {
    const observed = {
      ...await importOriginal<typeof import("node:timers")>(),
      setTimeout: () => rejectTimer("node:timers setTimeout"),
      setInterval: () => rejectTimer("node:timers setInterval"),
      setImmediate: () => rejectTimer("node:timers setImmediate"),
    }
    return { ...observed, default: observed }
  }))

  mocks.use(vi.doMock(import("node:timers/promises"), async (importOriginal) => {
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
  }))

  mocks.use(vi.doMock("node:events", async (importOriginal) => {
    const original = await importOriginal<typeof import("node:events")>()
    const on = (emitter: EventEmitter, event: string | symbol, options?: OnOptions) => {
      const changes = original.on(emitter, event, options)
      if (event !== "change" || !opening) return changes
      const next = changes.next.bind(changes)
      // The first pull follows consumption of the second knock's reply.
      changes.next = () => {
        const pending = next()
        watching.resolve(undefined)
        return pending
      }
      return changes
    }
    return Object.assign({}, original, { on })
  }))

  const window = await import("../../../src/window/control/open.ts")
  await test({
    open: async (options) => {
      // Event emitters can call listeners outside the opening call's async context.
      opening = true
      try {
        return await window.openDeskWindow(options)
      } finally {
        opening = false
      }
    },
    watching: watching.promise,
    retry: retry.promise,
  })
}
