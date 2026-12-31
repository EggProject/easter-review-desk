import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { waitUntil } from "@easter-review-desk/browser-harness/browser/extension-install/chrome/wait"

it.effect("uses an already visible window without launching an observer", () => Effect.promise(async () => {
  const subscribe = vi.fn(() => vi.fn())
  await expect(waitUntil(() => Promise.resolve(42), subscribe)).resolves.toBe(42)
  expect(subscribe).not.toHaveBeenCalled()
}))

it.effect("observes a profile replacement during the pending read without concurrent reads", () => Effect.promise(async () => {
  const subscribed = Promise.withResolvers<() => void>()
  const snapshot = Promise.withResolvers<string | undefined>()
  const stop = vi.fn()
  const probe = vi.fn<() => Promise<string | undefined>>()
    .mockResolvedValueOnce(undefined)
    .mockReturnValueOnce(snapshot.promise)
    .mockResolvedValue("installed")
  const result = waitUntil(probe, (changed) => {
    subscribed.resolve(changed)
    return stop
  })
  const changed = await subscribed.promise
  changed()
  changed()
  expect(probe).toHaveBeenCalledTimes(2)
  snapshot.resolve(undefined)
  await expect(result).resolves.toBe("installed")
  expect(probe).toHaveBeenCalledTimes(3)
  expect(stop).toHaveBeenCalledOnce()
}))

it.effect("reports an observer failure and releases the subscription", () => Effect.promise(async () => {
  const stop = vi.fn()
  const result = waitUntil(() => Promise.resolve("not installed"), (_, fail) => {
    fail(new Error("observer stopped"))
    return stop
  }, value => value === "installed")
  await expect(result).rejects.toThrow("observer stopped")
  await expect(result).rejects.toThrow("Last observed value: 'not installed'")
  expect(stop).toHaveBeenCalledOnce()
}))
