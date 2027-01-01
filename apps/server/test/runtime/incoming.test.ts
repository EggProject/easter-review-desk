import { expect, it } from "@effect/vitest"
import { stopIncompleteBodyOnShutdown } from "../../src/runtime/incoming.ts"

const url = "http://localhost/"

it("leaves requests without a body unchanged", () => {
  for (const method of ["GET", "HEAD", "POST"]) {
    const request = new Request(url, { method })
    expect(stopIncompleteBodyOnShutdown(request, new AbortController().signal)).toBe(request)
  }
})

it("keeps a completed request live during shutdown and follows a later client disconnect", async () => {
  const client = new AbortController()
  const stopping = new AbortController()
  const request = new Request(url, { method: "POST", body: "accepted", signal: client.signal })
  const input = stopIncompleteBodyOnShutdown(request, stopping.signal)
  expect(request.bodyUsed).toBe(false)
  expect(await input.text()).toBe("accepted")
  stopping.abort()
  expect(input.signal.aborted).toBe(false)
  client.abort()
  expect(input.signal.aborted).toBe(true)
})

it("cancels the incomplete upload only after its body is requested", async () => {
  const stopping = new AbortController()
  const reading = Promise.withResolvers<undefined>()
  const cancelled = Promise.withResolvers<undefined>()
  const body = new ReadableStream<Uint8Array>({
    pull: () => { reading.resolve(undefined) },
    cancel: () => { cancelled.resolve(undefined) },
  }, { highWaterMark: 0 })
  const input = stopIncompleteBodyOnShutdown(new Request(url, { method: "POST", body }), stopping.signal)
  expect(body.locked).toBe(false)
  const pending = input.arrayBuffer()
  await reading.promise
  stopping.abort()
  await expect(pending).rejects.toMatchObject({ name: "AbortError" })
  await cancelled.promise
  expect(input.signal.aborted).toBe(false)
})
