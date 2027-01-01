import { openTestPostgres, openTransientPostgres, postgresFlags } from "./postgres.ts"
import { client, signInDesk } from "../auth/client.ts"
import { config as settings } from "../../src/settings.ts"
import type { DatabaseConfig } from "@easter-review-desk/storage/storage"
import { fileURLToPath } from "node:url"
import { Effect, Schema } from "effect"

const readyLine = Schema.fromJsonString(Schema.Struct({ url: Schema.URLFromString }))
const main = new URL("../../dist/runtime/main.js", import.meta.url)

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
  let shutdownRequested = false
  let exitObserved = false
  const termination = exited.then((code) => {
    exitObserved = true
    return shutdownRequested ? undefined : new ProcessOutputFailed({ reason: "premature-exit", cause: code })
  })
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
    return undefined
  })().catch((cause: unknown) => new ProcessOutputFailed({ reason: "stdout", cause }))
  const drained = completed.then((failure) => failure ?? termination)
  const finished = Promise.race([drained, ready.promise.then(() => termination).then((failure) => failure ?? drained)])
  const checkFailure = (failure: ProcessOutputFailed | undefined) =>
    failure === undefined ? Effect.void : Effect.fail(failure)
  return {
    ready: Effect.promise(() => Promise.race([ready.promise, drained.then<URL | ProcessOutputFailed>((failure) => failure ?? ready.promise)])).pipe(
      Effect.flatMap((result) => result instanceof ProcessOutputFailed ? Effect.fail(result) : Effect.succeed(result)),
    ),
    finished: Effect.promise(() => finished).pipe(Effect.flatMap(checkFailure)),
    shutdown: (isRunning: () => boolean, kill: () => void) => Effect.promise(async () => {
      if (!exitObserved && isRunning()) {
        shutdownRequested = true
        kill()
      }
      const [readerFailure, exitFailure] = await Promise.all([completed, termination])
      return readerFailure ?? exitFailure
    }).pipe(Effect.flatMap(checkFailure)),
    announced: () => announced,
  }
}

export const spawnEntry = (
  folder: string, args: ReadonlyArray<string>, entry = main, ipc?: (message: unknown) => void, temporaryFolder?: string,
) =>
  Bun.spawn([process.execPath, fileURLToPath(entry), ...args], {
    cwd: folder, stdout: "pipe", stderr: "inherit", ...(ipc === undefined ? {} : { ipc }),
    ...(temporaryFolder === undefined ? {} : { env: { TMPDIR: temporaryFolder } }),
  })

export const launchServer = Effect.fnUntraced(function* (
  folder: string, database: DatabaseConfig, entry: URL, args: string[] = [], ipc?: (message: unknown) => void,
  temporaryFolder?: string,
) {
  const { child, output } = yield* Effect.acquireRelease(
    Effect.sync(() => {
      const child = spawnEntry(folder, ["--host", settings.listener.host, "--port", "0", "--data-dir", folder, ...postgresFlags(database), ...args], entry, ipc, temporaryFolder)
      const output = observeOutput(child.stdout, child.exited, (chunk) => { process.stdout.write(chunk) })
      return { child, output }
    }),
    ({ child, output }) => output.shutdown(
      () => child.exitCode === null && child.signalCode === null,
      () => { child.kill() },
    ).pipe(Effect.catch((failure) => output.announced() ? Effect.die(failure) : Effect.void)),
  )
  const url = yield* output.ready
  return { child, output, url }
})

const processRequest = (
  url: URL, output: ReturnType<typeof observeOutput>, headers: Effect.Success<ReturnType<typeof client>>["headers"],
) =>
  (path: string, init?: RequestInit) =>
    Effect.raceFirst(
      Effect.promise((signal) => fetch(new URL(path, url), { ...init, headers: headers(path, init), signal, redirect: "manual" })),
      Effect.andThen(Effect.orDie(output.finished), Effect.never),
    )

export const openDeskProcess = Effect.fnUntraced(function* (
  folder: string, entry: URL = main, args: string[] = [], ipc?: (message: unknown) => void, temporaryFolder?: string,
) {
  const database = yield* openTransientPostgres(folder)
  const { child, output, url } = yield* launchServer(folder, database, entry, args, ipc, temporaryFolder)
  const { deskCookie, token } = yield* signInDesk(folder, url)
  const request = processRequest(url, output, (_, init) => {
    const headers = new Headers(init?.headers)
    headers.set("cookie", deskCookie)
    return headers
  })
  return { request, child, url, credentials: { deskCookie, token } }
})

export const openProcess = Effect.fnUntraced(function* (
  folder: string, entry: URL = main, args: string[] = [], ipc?: (message: unknown) => void,
) {
  const database = yield* openTestPostgres(folder)
  const { child, output, url } = yield* launchServer(folder, database, entry, args, ipc)
  const credentials = yield* client(folder, url, args)
  const request = processRequest(url, output, credentials.headers)
  return { request, child, url, credentials }
})

export const start = (folder: string, entry?: URL, args?: string[]) =>
  openProcess(folder, entry, args).pipe(Effect.map(({ request }) => request))
