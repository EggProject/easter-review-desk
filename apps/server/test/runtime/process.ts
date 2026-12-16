import { fileURLToPath } from "node:url"
import { Effect, Schema } from "effect"

const readyLine = Schema.fromJsonString(Schema.Struct({ url: Schema.URLFromString }))
const main = new URL("../../src/main.ts", import.meta.url)

class ProcessOutputFailed extends Schema.TaggedError<ProcessOutputFailed>()("ProcessOutputFailed", {
  reason: Schema.Literals(["malformed-readiness", "premature-exit", "stdout"]),
  cause: Schema.Defect(),
}) {}

export const observeOutput = (
  stdout: ReadableStream<Uint8Array<ArrayBuffer>>,
  exited: Promise<number>,
  forward: (chunk: string) => void,
) => {
  const ready = Promise.withResolvers<URL>()
  let announced = false
  const completed = (async () => {
    const decoder = new TextDecoder("utf-8", { fatal: true })
    let line = ""
    for await (const bytes of stdout) {
      const chunk = decoder.decode(bytes, { stream: true })
      if (announced) {
        forward(chunk)
        continue
      }
      line += chunk
      const end = line.indexOf("\n")
      if (end === -1) continue
      const decoded = Schema.decodeUnknownExit(readyLine)(line.slice(0, end))
      if (decoded._tag === "Failure") return new ProcessOutputFailed({ reason: "malformed-readiness", cause: decoded.cause })
      announced = true
      ready.resolve(decoded.value.url)
      forward(line.slice(end + 1))
    }
    const tail = decoder.decode()
    if (announced && tail !== "") forward(tail)
    return announced ? undefined : new ProcessOutputFailed({ reason: "premature-exit", cause: await exited })
  })().catch((cause: unknown) => new ProcessOutputFailed({ reason: "stdout", cause }))
  return {
    ready: Effect.promise(() => Promise.race([ready.promise, completed.then<URL | ProcessOutputFailed>((failure) => failure ?? ready.promise)])).pipe(
      Effect.flatMap((result) => result instanceof ProcessOutputFailed ? Effect.fail(result) : Effect.succeed(result)),
    ),
    finished: Effect.promise(() => completed).pipe(
      Effect.flatMap((failure) => failure === undefined ? Effect.void : Effect.fail(failure)),
    ),
    announced: () => announced,
  }
}

export const spawnEntry = (folder: string, args: ReadonlyArray<string>, entry = main, ipc?: (message: unknown) => void) =>
  Bun.spawn([process.execPath, fileURLToPath(entry), ...args], {
    cwd: folder, stdout: "pipe", stderr: "inherit", ...(ipc === undefined ? {} : { ipc }),
  })

export const openProcess = Effect.fnUntraced(function* (
  folder: string, entry: URL = main, args: string[] = [], ipc?: (message: unknown) => void,
) {
  const { child, output } = yield* Effect.acquireRelease(
    Effect.sync(() => {
      const child = spawnEntry(folder, ["--host", "127.0.0.1", "--port", "0", "--data-dir", folder, ...args], entry, ipc)
      const output = observeOutput(child.stdout, child.exited, (chunk) => { process.stdout.write(chunk) })
      return { child, output }
    }),
    ({ child, output }) => Effect.promise(async () => {
      child.kill()
      await child.exited
    }).pipe(Effect.andThen(output.finished.pipe(Effect.catch((failure) =>
      output.announced() ? Effect.die(failure) : Effect.void)))),
  )
  const url = yield* output.ready
  const request = (path: string, init?: RequestInit) =>
    Effect.raceFirst(
      Effect.promise((signal) => fetch(new URL(path, url), { ...init, signal, redirect: "manual" })),
      Effect.andThen(Effect.orDie(output.finished), Effect.never),
    )
  return { request, child, url }
})

export const start = (folder: string, entry?: URL, args?: string[]) =>
  openProcess(folder, entry, args).pipe(Effect.map(({ request }) => request))

