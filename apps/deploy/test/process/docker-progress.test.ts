import { PassThrough } from "node:stream"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit } from "effect"
import { afterEach, vi } from "vitest"
import { dockerProgress } from "@easter-review-desk/image-build/image-build"

function terminal(interactive = true, noColor?: string) {
  const errors = Object.assign(new PassThrough(), {
    isTTY: interactive,
    cursorTo: vi.fn(),
    moveCursor: vi.fn(),
    clearLine: vi.fn(),
  })
  const output = { isTTY: interactive }
  return { errors, output, noColor }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe("Docker progress", () => {
  for (const outcome of ["success", "failure", "interrupt"]) {
    it.effect(`clears the active spinner on ${outcome}`, () => Effect.gen(function* () {
      vi.stubEnv("CI", undefined)
      vi.stubEnv("TERM", "xterm")
      const streams = terminal()
      const output = vi.spyOn(streams.errors, "write")
      const progress = dockerProgress("docker save images.tar", streams)
      const result = yield* Effect.exit(Effect.scoped(Effect.gen(function* () {
        const spinner = yield* progress
        expect(spinner?.isSpinning).toBe(true)
        if (outcome === "failure") return yield* Effect.fail("failed")
        if (outcome === "interrupt") return yield* Effect.interrupt
      })))
      expect(Exit.isSuccess(result)).toBe(outcome === "success")
      expect(streams.errors.clearLine).toHaveBeenCalled()
      expect(output.mock.calls.map(([chunk]) => String(chunk)).join("")).toContain("docker save images.tar")
      expect(output).toHaveBeenLastCalledWith("\u001b[?25h")
    }))
  }

  it.effect("leaves redirected streams and NO_COLOR plain", () => Effect.gen(function* () {
    for (const streams of [terminal(false), terminal(true, "1"), { ...terminal(), output: { isTTY: false } }]) {
      expect(yield* Effect.scoped(dockerProgress("docker save", streams))).toBeUndefined()
      expect(streams.errors.readableLength).toBe(0)
    }
  }))
})
