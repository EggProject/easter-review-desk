import { runInNewContext } from "node:vm"
import { expect, it } from "@effect/vitest"
import { captureStable } from "@easter-review-desk/browser-harness/browser/cdp-capture"

function target(...frames: string[]) {
  const calls: string[] = []
  return {
    calls,
    evaluate() {
      calls.push("prepare")
      return Promise.resolve(undefined)
    },
    screenshot() {
      const frame = frames.shift()
      if (frame === undefined) throw new Error("Unexpected capture")
      calls.push(frame)
      return Promise.resolve(Buffer.from(frame))
    },
  }
}

it("prepares once, then accepts two adjacent byte-identical frames at the limit", async () => {
  const panel = target("A", "B", "A", "A")
  expect(await captureStable(panel, 4)).toEqual(Buffer.from("A"))
  expect(panel.calls).toEqual(["prepare", "A", "B", "A", "A"])
})

it("stops as soon as the frames agree", async () => {
  const panel = target("A", "A")
  expect(await captureStable(panel, 4)).toEqual(Buffer.from("A"))
  expect(panel.calls).toEqual(["prepare", "A", "A"])
})

it("fails rather than accepting a non-consecutive match", async () => {
  const panel = target("A", "B", "A", "A")
  await expect(captureStable(panel, 3)).rejects.toThrow("No consecutive CDP screenshots matched")
  expect(panel.calls).toEqual(["prepare", "A", "B", "A"])
})

it.each([0, 1, -1, 2.5, Infinity, NaN])("rejects an invalid capture limit %s before touching the target", async limit => {
  const panel = target()
  await expect(captureStable(panel, limit)).rejects.toThrow(RangeError)
  expect(panel.calls).toEqual([])
})

it("propagates preparation and screenshot failures", async () => {
  const panel = target()
  const evaluate = () => Promise.reject(new Error("Broken panel font"))
  await expect(captureStable({ ...panel, evaluate }, 2)).rejects.toThrow("Broken panel font")
  expect(panel.calls).toEqual([])
  await expect(captureStable(panel, 2)).rejects.toThrow("Unexpected capture")
})

it("finishes finite motion, cancels infinite motion and waits for image and font readiness", async () => {
  const calls: string[] = []
  const image = Promise.withResolvers<undefined>()
  const font = Promise.withResolvers<undefined>()
  const decoding = Promise.withResolvers<undefined>()
  const loading = Promise.withResolvers<undefined>()
  const animated = (endTime: number) => ({
    effect: { getComputedTiming: () => ({ endTime }) },
    finish: () => calls.push("finish " + String(endTime)),
    cancel: () => calls.push("cancel " + String(endTime)),
  })
  const document = {
    querySelectorAll: () => [{ style: { setProperty: (...args: string[]) => calls.push(args.join(" ")) } }],
    getAnimations: () => [animated(1), animated(Infinity)],
    images: [{ decode: () => { decoding.resolve(undefined); return image.promise } }],
    fonts: { get ready() { loading.resolve(undefined); return font.promise } },
  }
  const panel = target("A", "A")
  const capture = captureStable({
    ...panel,
    async evaluate(expression) {
      const prepared: unknown = runInNewContext(expression, { document })
      await prepared
    },
  }, 2)
  await decoding.promise
  expect(calls).toEqual(["caret-color transparent important", "finish 1", "cancel Infinity"])
  expect(panel.calls).toEqual([])
  image.resolve(undefined)
  await loading.promise
  expect(panel.calls).toEqual([])
  font.resolve(undefined)
  expect(await capture).toEqual(Buffer.from("A"))
})
