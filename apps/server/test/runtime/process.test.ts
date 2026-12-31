import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Cause, Effect, Fiber } from "effect"
import { observeOutput, openProcess } from "./process.ts"

const bytes = (text: string) => new TextEncoder().encode(text)

it.live.each([
  { line: "not JSON\n", reason: "malformed-readiness" },
  { line: "", reason: "premature-exit" },
])("separates $reason from successful readiness", ({ line, reason }) =>
  Effect.gen(function* () {
    const stdout = new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(controller) {
        controller.enqueue(bytes(line))
        controller.close()
      },
    })
    const output = observeOutput(stdout, Promise.resolve(7), () => {})
    expect(yield* Effect.flip(output.ready)).toMatchObject({ _tag: "ProcessOutputFailed", reason })
    expect(yield* Effect.flip(output.finished)).toMatchObject({ _tag: "ProcessOutputFailed", reason })
  }))

it.live("forwards the first remainder and later bytes and exposes a stream failure after readiness", () =>
  Effect.gen(function* () {
    const cause = new Error("Output failed")
    const sent: string[] = []
    const stream = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>()
    const writer = stream.writable.getWriter()
    const exit = Promise.withResolvers<number>()
    const output = observeOutput(stream.readable, exit.promise, (chunk) => { sent.push(chunk) })
    yield* Effect.promise(() => writer.write(bytes('{"url":"http://127.0.0.1:1234"}\nfirst')))
    expect((yield* output.ready).origin).toBe("http://127.0.0.1:1234")
    yield* Effect.promise(() => writer.write(bytes("second")))
    yield* Effect.promise(() => writer.abort(cause))
    const failure = yield* Effect.flip(output.finished)
    exit.resolve(0)
    expect(failure).toMatchObject({ _tag: "ProcessOutputFailed", reason: "stdout", cause })
    expect(sent).toStrictEqual(["first", "second"])
  }))

it.live("allows a requested shutdown after readiness and drains the final output", () =>
  Effect.gen(function* () {
    const stream = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>()
    const writer = stream.writable.getWriter()
    const exit = Promise.withResolvers<number>()
    const forwarded: string[] = []
    const output = observeOutput(stream.readable, exit.promise, (chunk) => { forwarded.push(chunk) })
    yield* Effect.promise(() => writer.write(bytes('{"url":"http://127.0.0.1:1234"}\n')))
    expect((yield* output.ready).port).toBe("1234")
    const shutdown = yield* Effect.forkChild(output.shutdown(() => true, () => {
      exit.resolve(143)
    }))
    yield* Effect.promise(() => exit.promise)
    yield* Effect.promise(() => writer.write(bytes("last output")))
    yield* Effect.promise(() => writer.close())
    yield* Fiber.join(shutdown)
    yield* output.finished
    expect(forwarded.join("")).toBe("last output")
  }))

it.live.each([
  { first: "stdout", code: 7 },
  { first: "exit", code: 7 },
  { first: "exit", code: 0 },
])("reports an unrequested exit ($code) when $first ends first", ({ first, code }) =>
  Effect.gen(function* () {
    const stream = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>()
    const writer = stream.writable.getWriter()
    const exit = Promise.withResolvers<number>()
    const output = observeOutput(stream.readable, exit.promise, () => {})
    yield* Effect.promise(() => writer.write(bytes('{"url":"http://127.0.0.1:1234"}\n')))
    expect((yield* output.ready).port).toBe("1234")
    if (first === "stdout") yield* Effect.promise(() => writer.close())
    exit.resolve(code)
    yield* Effect.promise(() => exit.promise)
    if (first === "exit") yield* Effect.promise(() => writer.close())
    const failure = yield* Effect.exit(output.finished)
    expect(failure._tag === "Failure" && Cause.findError(failure.cause)).toMatchObject({
      _tag: "Success", success: { _tag: "ProcessOutputFailed", reason: "premature-exit", cause: code },
    })
  }))

it.live("reports an unrequested exit when releasing a scope that only waited for readiness", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    let code: number | undefined
    const result = yield* Effect.exit(Effect.scoped(Effect.gen(function* () {
      const { child } = yield* openProcess(folder)
      child.kill("SIGKILL")
      code = yield* Effect.promise(() => child.exited)
    })))
    expect(typeof code).toBe("number")
    expect(result._tag === "Failure" && Cause.findDefect(result.cause)).toMatchObject({
      _tag: "Success", success: { _tag: "ProcessOutputFailed", reason: "premature-exit", cause: code },
    })
  })))

it.live("keeps a clock server startup failure off the readiness stream", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const entry = new URL("../../dist/runtime/clock-entry.js", import.meta.url)
    const result = yield* Effect.flip(openProcess(folder, entry, ["invalid-clock"]))
    expect(result).toMatchObject({ _tag: "ProcessOutputFailed", reason: "premature-exit" })
  })))
