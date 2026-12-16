import { Effect } from "effect"
import type { EventEmitter, OnOptions } from "node:events"
import { vi } from "vitest"
import type { openDeskWindow } from "../../../src/window/control/open.ts"

interface Observation {
  open: typeof openDeskWindow
  watching: Promise<undefined>
  retry: Promise<never>
}

export function observeOwnerWait(
  test: (observation: Observation, signal: AbortSignal) => Promise<void>,
  openWindow?: typeof openDeskWindow,
) {
  return Effect.acquireUseRelease(
    Effect.sync(() => new DisposableStack()),
    (hooks) => Effect.promise(async (signal) => {
      const observation = await installOwnerWait(hooks, openWindow)
      signal.throwIfAborted()
      await test(observation, signal)
    }),
    (hooks) => Effect.sync(() => { hooks.dispose() }),
  )
}

async function installOwnerWait(hooks: DisposableStack, openWindow?: typeof openDeskWindow): Promise<Observation> {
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
  const timeout = hooks.use(vi.spyOn(globalThis, "setTimeout"))
  timeout.mockImplementation((...args) => opening ? rejectTimer("setTimeout") : setTimeout(...args))
  const interval = hooks.use(vi.spyOn(globalThis, "setInterval"))
  interval.mockImplementation((...args) => opening ? rejectTimer("setInterval") : setInterval(...args))
  const immediate = hooks.use(vi.spyOn(globalThis, "setImmediate"))
  immediate.mockImplementation((...args) => opening ? rejectTimer("setImmediate") : setImmediate(...args))
  const bunSleep = hooks.use(vi.spyOn(Bun, "sleep"))
  bunSleep.mockImplementation((delay) => opening ? rejectTimer("Bun.sleep") : sleep(delay))

  // Bun's named built-in exports do not follow changes to the default export.
  hooks.use(vi.doMock("node:timers", async (importOriginal) => {
    const observed = { ...await importOriginal<typeof import("node:timers")>() }
    if (!hooks.disposed) {
      hooks.use(vi.spyOn(observed, "setTimeout")).mockImplementation(() => rejectTimer("node:timers setTimeout"))
      hooks.use(vi.spyOn(observed, "setInterval")).mockImplementation(() => rejectTimer("node:timers setInterval"))
      hooks.use(vi.spyOn(observed, "setImmediate")).mockImplementation(() => rejectTimer("node:timers setImmediate"))
    }
    return { ...observed, default: observed }
  }))

  hooks.use(vi.doMock(import("node:timers/promises"), async (importOriginal) => {
    const original = await importOriginal()
    const observed = { ...original }
    if (!hooks.disposed) {
      observed.scheduler = {
        yield: original.scheduler.yield.bind(original.scheduler),
        wait: original.scheduler.wait.bind(original.scheduler),
      }
      hooks.use(vi.spyOn(observed, "setTimeout")).mockImplementation(() => rejectTimer("node:timers/promises setTimeout"))
      hooks.use(vi.spyOn(observed, "setInterval")).mockImplementation(() => rejectTimer("node:timers/promises setInterval"))
      hooks.use(vi.spyOn(observed.scheduler, "wait")).mockImplementation(() => rejectTimer("node:timers/promises scheduler.wait"))
    }
    return { ...observed, default: observed }
  }))

  hooks.use(vi.doMock("node:events", async (importOriginal) => {
    const original = await importOriginal<typeof import("node:events")>()
    const on = (emitter: EventEmitter, event: string | symbol, options?: OnOptions) => {
      const changes = original.on(emitter, event, options)
      if (event !== "change" || !opening || hooks.disposed) return changes
      const next = changes.next.bind(changes)
      // The first pull follows consumption of the second knock's reply.
      hooks.use(vi.spyOn(changes, "next")).mockImplementation(() => {
        const pending = next()
        watching.resolve(undefined)
        return pending
      })
      return changes
    }
    return Object.assign({}, original, { on })
  }))

  const open = openWindow ?? (await import("../../../src/window/control/open.ts")).openDeskWindow
  return {
    open: async (options) => {
      // Event emitters can call listeners outside the opening call's async context.
      opening = true
      try {
        return await open(options)
      } finally {
        opening = false
      }
    },
    watching: watching.promise,
    retry: retry.promise,
  }
}
