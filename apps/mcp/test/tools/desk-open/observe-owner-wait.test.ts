import { expect, it } from "@effect/vitest"
import { Effect, Exit, Fiber } from "effect"
import { vi } from "vitest"
import { windowError } from "../../../src/window/control/protocol.ts"
import { observeOwnerWait } from "./observe-owner-wait.ts"

async function observerHooks() {
  const [timers, promises, events] = await Promise.all([
    import("node:timers"), import("node:timers/promises"), import("node:events"),
  ])
  return {
    timeout: globalThis.setTimeout,
    interval: globalThis.setInterval,
    immediate: globalThis.setImmediate,
    sleep: Bun.sleep,
    timerTimeout: timers.setTimeout,
    timerInterval: timers.setInterval,
    timerImmediate: timers.setImmediate,
    promiseTimeout: promises.setTimeout,
    promiseInterval: promises.setInterval,
    scheduler: promises.scheduler,
    on: events.on,
  }
}

async function checkRetainedTimers(installed: Awaited<ReturnType<typeof observerHooks>>, wait: typeof installed.scheduler.wait) {
  const value = "timer value"
  for (const timeout of [installed.timeout, installed.timerTimeout]) {
    expect(await new Promise<string>((resolve) => { timeout(resolve, 0, value) })).toBe(value)
  }
  for (const interval of [installed.interval, installed.timerInterval]) {
    expect(await new Promise<string>((resolve) => {
      const handle = interval((received: string) => {
        clearInterval(handle)
        resolve(received)
      }, 0, value)
    })).toBe(value)
  }
  for (const immediate of [installed.immediate, installed.timerImmediate]) {
    expect(await new Promise<string>((resolve) => { immediate(resolve, value) })).toBe(value)
  }
  await expect(installed.sleep(0)).resolves.toBeUndefined()
  expect(await installed.promiseTimeout(0, value)).toBe(value)
  const ticks = installed.promiseInterval(0, value)
  try {
    expect(await ticks.next()).toEqual({ value, done: false })
  } finally {
    await ticks.return?.()
  }
  await expect(wait(0)).resolves.toBeUndefined()
}

it.live("restores every owner wait hook when interrupted with an open pending", () =>
  Effect.scoped(Effect.gen(function* () {
    const reply = windowError("Mock window closed")
    const finish = Promise.withResolvers<typeof reply>()
    const openDeskWindow = vi.fn(() => finish.promise)
    yield* Effect.addFinalizer(() => Effect.sync(() => { finish.resolve(reply) }))
    const originals = yield* Effect.promise(observerHooks)
    const entered = Promise.withResolvers<{
      installed: Awaited<ReturnType<typeof observerHooks>>
      opening: Promise<unknown>
      checkTimers: () => Promise<void>
      checkIterator: () => Promise<void>
    }>()
    const fiber = yield* Effect.forkChild(observeOwnerWait(async ({ open, watching, retry }) => {
      const installed = await observerHooks()
      const wait = installed.scheduler.wait.bind(installed.scheduler)
      const { EventEmitter } = await import("node:events")
      const opening = open({ address: "http://127.0.0.1", profile: "", extensionPath: "" })
      const events = new EventEmitter()
      const changes = installed.on(events, "change")
      const hookedNext = Object.getOwnPropertyDescriptor(changes, "next")
      const retainedNext: unknown = hookedNext?.value
      const next = changes.next.bind(changes)
      const pending = next()
      try {
        await watching
        entered.resolve({ installed, opening, checkTimers: () => Promise.race([retry, checkRetainedTimers(installed, wait)]), checkIterator: async () => {
          expect(Object.getOwnPropertyDescriptor(changes, "next")).not.toEqual(hookedNext)
          if (!vi.isMockFunction(retainedNext)) throw new Error("Missing iterator hook")
          expect(retainedNext.getMockImplementation()).toBeUndefined()
          const restoredEvents = new EventEmitter()
          const restored = installed.on(restoredEvents, "change")
          try {
            const nextFromRetainedOn: unknown = Object.getOwnPropertyDescriptor(restored, "next")?.value
            expect(vi.isMockFunction(nextFromRetainedOn)).toBe(false)
            const restoredPull = restored.next()
            restoredEvents.emit("change", "first")
            expect(await restoredPull).toEqual({ value: ["first"], done: false })
            events.emit("change")
            await pending
            const retainedPull = next()
            events.emit("change", "second")
            expect(await retainedPull).toEqual({ value: ["second"], done: false })
          } finally {
            await restored.return?.()
          }
        } })
        await opening
      } finally {
        events.emit("change")
        await pending
        await changes.return?.()
      }
    }, openDeskWindow))
    const { installed, opening, checkTimers, checkIterator } = yield* Effect.promise(() => entered.promise)
    expect(openDeskWindow).toHaveBeenCalledOnce()
    const originalHooks = Object.values(originals)
    Object.values(installed).forEach((hook, index) => { expect(hook).not.toBe(originalHooks[index]) })
    yield* Fiber.interrupt(fiber)
    expect(Exit.hasInterrupts(yield* Fiber.await(fiber))).toBe(true)
    const restored = yield* Effect.promise(observerHooks)
    Object.values(restored).forEach((hook, index) => { expect(hook).toBe(originalHooks[index]) })
    yield* Effect.promise(checkTimers)
    yield* Effect.promise(checkIterator)
    expect(yield* Effect.promise(() => Promise.race([opening, Promise.resolve("pending")]))).toBe("pending")
  })))
