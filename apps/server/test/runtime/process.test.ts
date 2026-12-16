import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { observeOutput } from "./process.ts"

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
    const output = observeOutput(stream.readable, Promise.resolve(0), (chunk) => { sent.push(chunk) })
    yield* Effect.promise(() => writer.write(bytes('{"url":"http://127.0.0.1:1234"}\nfirst')))
    expect((yield* output.ready).origin).toBe("http://127.0.0.1:1234")
    yield* Effect.promise(() => writer.write(bytes("second")))
    yield* Effect.promise(() => writer.abort(cause))
    const failure = yield* Effect.flip(output.finished)
    expect(failure).toMatchObject({ _tag: "ProcessOutputFailed", reason: "stdout", cause })
    expect(sent).toStrictEqual(["first", "second"])
  }))
