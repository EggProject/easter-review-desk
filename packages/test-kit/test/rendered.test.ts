import { expect, it, vi } from "@effect/vitest"
import { contains, matches, rendered } from "@easter-review-desk/browser-harness/browser/rendered"

it("reads once per change and releases the subscription when the exact value arrives", async () => {
  const change = Promise.withResolvers<undefined>()
  const listening = Promise.withResolvers<undefined>()
  const evaluate = vi.fn(async (expression: string) => {
    if (!expression.endsWith(".next()")) return
    listening.resolve(undefined)
    await change.promise
  })
  const read = vi.fn().mockReturnValueOnce(["pending"]).mockReturnValue(["ready"])
  const result = rendered({ evaluate }, read, matches(["ready"]))
  await listening.promise
  expect(read).toHaveBeenCalledOnce()
  change.resolve(undefined)
  await expect(result).resolves.toEqual(["ready"])
  expect(read).toHaveBeenCalledTimes(2)
  expect(evaluate).toHaveBeenLastCalledWith(expect.stringContaining(".close()"))
})

it("reports the last observation when the panel disconnects", async () => {
  const evaluate = vi.fn<(expression: string) => Promise<unknown>>()
    .mockResolvedValueOnce(true).mockRejectedValueOnce(new Error("disconnected"))
  await expect(rendered({ evaluate }, () => "pending", contains("ready")))
    .rejects.toThrow("disconnected. Last observed value: 'pending'")
  expect(evaluate).toHaveBeenLastCalledWith(expect.stringContaining(".close()"))
})

it("retains the read failure and releases the handle when observer cleanup fails", async () => {
  const readError = new Error("read failed")
  const closeError = new Error("document closed")
  const dispose = vi.fn().mockResolvedValue(undefined)
  const target = {
    evaluate: vi.fn(),
    evaluateHandle: vi.fn().mockResolvedValue({ evaluate: vi.fn().mockRejectedValue(closeError), dispose }),
  }
  const observation = rendered(target, () => { throw readError }, matches("ready"))
  await expect(observation).rejects.toMatchObject({
    message: "read failed. Cleanup failed: document closed. Last observed value: <no sample>",
    cause: { errors: [readError, closeError], cause: readError },
  })
  expect(dispose).toHaveBeenCalledOnce()
})
