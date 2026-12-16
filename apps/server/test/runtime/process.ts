import { fileURLToPath } from "node:url"
import { Effect, Schema } from "effect"

const decodeReady = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ url: Schema.String })))
const main = new URL("../../src/main.ts", import.meta.url)

export const openProcess = Effect.fnUntraced(function* (
  folder: string, entry: URL = main, args: string[] = [], ipc?: (message: unknown) => void,
) {
  const child = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.spawn([
      process.execPath, fileURLToPath(entry), "--host", "127.0.0.1", "--port", "0", "--data-dir", folder, ...args,
    ], { cwd: folder, stdout: "pipe", stderr: "inherit", ...(ipc === undefined ? {} : { ipc }) })),
    (process) => Effect.promise(async () => {
      process.kill()
      await process.exited
    }),
  )
  const ready = Promise.withResolvers<string>()
  void (async () => {
    let line = ""
    let announced = false
    for await (const chunk of child.stdout.pipeThrough(new TextDecoderStream())) {
      if (announced) {
        process.stdout.write(chunk)
        continue
      }
      line += chunk
      const end = line.indexOf("\n")
      if (end === -1) continue
      ready.resolve(decodeReady(line.slice(0, end)).url)
      announced = true
      process.stdout.write(line.slice(end + 1))
    }
    if (!announced) throw new Error(`The server exited before readiness with status ${String(await child.exited)}`)
  })().catch(ready.reject)
  const url = yield* Effect.tryPromise(() => ready.promise)
  const request = (path: string, init?: RequestInit) =>
    Effect.promise((signal) => fetch(new URL(path, url), { ...init, signal, redirect: "manual" }))
  return { request, child }
})

export const start = (folder: string, entry?: URL, args?: string[]) =>
  openProcess(folder, entry, args).pipe(Effect.map(({ request }) => request))

