import { expect, it } from "@effect/vitest"
import { Effect, Exit, Fiber } from "effect"
import { vi } from "vitest"
import { windowError } from "../../../src/window/control/protocol.ts"
import { observeOwnerWait } from "./observe-owner-wait.ts"

async function observerHooks() {
  const [timers, promises, events] = await Promise.all([
    import("node:timers"), import("node:timers/promises"), import("node:events"),
  ])
  return [
    globalThis.setTimeout, globalThis.setInterval, globalThis.setImmediate, Bun.sleep,
    timers.setTimeout, timers.setInterval, timers.setImmediate,
    promises.setTimeout, promises.setInterval, promises.scheduler, events.on,
  ]
}

it.live("restores every owner wait hook when interrupted with an open pending", () =>
  Effect.scoped(Effect.gen(function* () {
    const reply = windowError("Mock window closed")
    const finish = Promise.withResolvers<typeof reply>()
    yield* Effect.acquireRelease(
      Effect.sync(() => vi.doMock(import("../../../src/window/control/open.ts"), () => ({
        openDeskWindow: () => finish.promise,
      }))),
      (mock) => Effect.sync(() => {
        finish.resolve(reply)
        mock[Symbol.dispose]()
      }),
    )
    const originals = yield* Effect.promise(observerHooks)
    const entered = Promise.withResolvers<{
      installed: Awaited<ReturnType<typeof observerHooks>>
      opening: Promise<unknown>
      checkIterator: () => void
    }>()
    const fiber = yield* Effect.forkChild(observeOwnerWait(async ({ open, watching }) => {
      const installed = await observerHooks()
      const { EventEmitter, on } = await import("node:events")
      const opening = open({ address: "http://127.0.0.1", profile: "", extensionPath: "" })
      const events = new EventEmitter()
      const changes = on(events, "change")
      const hookedNext = Object.getOwnPropertyDescriptor(changes, "next")
      const pending = changes.next()
      try {
        await watching
        entered.resolve({ installed, opening, checkIterator: () => {
          expect(Object.getOwnPropertyDescriptor(changes, "next")).not.toEqual(hookedNext)
        } })
        await opening
      } finally {
        events.emit("change")
        await pending
        await changes.return?.()
      }
    }))
    const { installed, opening, checkIterator } = yield* Effect.promise(() => entered.promise)
    installed.forEach((hook, index) => { expect(hook).not.toBe(originals[index]) })
    yield* Fiber.interrupt(fiber)
    expect(Exit.hasInterrupts(yield* Fiber.await(fiber))).toBe(true)
    const restored = yield* Effect.promise(observerHooks)
    restored.forEach((hook, index) => { expect(hook).toBe(originals[index]) })
    checkIterator()
    expect(yield* Effect.promise(() => Promise.race([opening, Promise.resolve("pending")]))).toBe("pending")
  })))
