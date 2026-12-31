import { basename } from "node:path"
import { Context, Effect, Layer, Option, Ref } from "effect"
import { Deployment } from "@easter-review-desk/deployment-settings/deployment-settings"
import { apis, type Api } from "./apis.ts"
import { decodeEnvelope, type Envelope } from "./envelope.ts"
import { DsmRefused, DsmUnexpected, DsmUnreachable } from "./errors.ts"

export interface DsmTarget {
  readonly origin: string
  readonly tls: BunFetchRequestInitTLS
}

export interface DsmSession {
  readonly sid: string
  readonly token: string
}

// Extra trusted certificates in PEM form, for a DSM whose certificate a private CA signed.
export const ExtraCertificates = Context.Reference<string | undefined>("@easter-review-desk/upgrade-checks/dsm/ExtraCertificates", {
  defaultValue: () => undefined,
})

type Params = Readonly<Record<string, string>>

export class Dsm extends Context.Service<Dsm, {
  request(step: string, api: Api, method: string, params?: Params): Effect.Effect<Envelope, DsmUnreachable | DsmUnexpected>
  call(step: string, api: Api, method: string, params?: Params): Effect.Effect<unknown, DsmUnreachable | DsmUnexpected | DsmRefused>
  stream(step: string, api: Api, method: string, params?: Params): Effect.Effect<void, DsmUnreachable | DsmUnexpected | DsmRefused>
  upload(step: string, folder: string, file: string, overwrite: boolean): Effect.Effect<void, DsmUnreachable | DsmUnexpected | DsmRefused>
  download(step: string, path: string): Effect.Effect<string, DsmUnreachable | DsmUnexpected | DsmRefused>
  begin(session: DsmSession): Effect.Effect<void>
  end: Effect.Effect<void>
}>()("@easter-review-desk/upgrade-checks/dsm/Dsm") {
  static readonly layer = (target: DsmTarget) => Layer.effect(Dsm, Effect.gen(function* () {
    const { config } = yield* Deployment
    const session = yield* Ref.make(Option.none<DsmSession>())
    const ca = yield* ExtraCertificates
    const tls = ca === undefined ? target.tls : { ...target.tls, ca }
    const url = new URL(config.dsm.entry, target.origin)

    const send = (step: string, init: { readonly body: URLSearchParams | FormData; readonly query?: URLSearchParams }) =>
      Effect.gen(function* () {
        const current = yield* Ref.get(session)
        const headers: Record<string, string> = Option.isSome(current) ? { "X-SYNO-TOKEN": current.value.token } : {}
        const address = new URL(url)
        if (init.query) address.search = init.query.toString()
        return yield* Effect.tryPromise({
          try: (signal) => fetch(address, { method: "POST", redirect: "error", body: init.body, headers, tls, signal }),
          catch: (cause) => new DsmUnreachable({ step, cause }),
        })
      })

    const form = (api: Api, method: string, params: Params) => Effect.map(Ref.get(session), (current) => {
      const body = new URLSearchParams({ api: api.api, version: String(api.version), method, ...params })
      if (Option.isSome(current)) body.set("_sid", current.value.sid)
      return body
    })

    const envelope = (step: string, response: Response) => Effect.tryPromise({
      try: (): Promise<unknown> => response.json(),
      catch: (cause) => new DsmUnexpected({ step, cause }),
    }).pipe(Effect.flatMap((body) => decodeEnvelope(body).pipe(Effect.mapError((cause) => new DsmUnexpected({ step, cause })))))

    const request = (step: string, api: Api, method: string, params: Params = {}) =>
      form(api, method, params).pipe(
        Effect.flatMap((body) => send(step, { body })),
        Effect.flatMap((response) => envelope(step, response)),
      )

    const succeed = (step: string) => (answer: Envelope) => answer.success
      ? Effect.succeed(answer.data)
      : Effect.fail(new DsmRefused({ step, ...(answer.error && { code: answer.error.code }) }))

    return Dsm.of({
      request,
      call: (step, api, method, params) => request(step, api, method, params).pipe(Effect.flatMap(succeed(step))),
      stream: (step, api, method, params = {}) => form(api, method, params).pipe(
        Effect.flatMap((body) => send(step, { body })),
        Effect.flatMap((response) => Effect.gen(function* () {
          if (!response.ok) return yield* new DsmUnexpected({ step, cause: response.status })
          const output = yield* Effect.tryPromise({ try: () => response.text(), catch: (cause) => new DsmUnreachable({ step, cause }) }).pipe(Effect.option)
          if (Option.isNone(output)) return
          for (const line of output.value.split("\n")) {
            if (!line.trimStart().startsWith("{")) continue
            const parsed = yield* Effect.try((): unknown => JSON.parse(line)).pipe(Effect.option)
            if (Option.isNone(parsed)) continue
            const result = yield* decodeEnvelope(parsed.value).pipe(Effect.option)
            if (Option.isSome(result)) yield* succeed(step)(result.value)
          }
        })),
      ),
      upload: (step, folder, file, overwrite) => Effect.gen(function* () {
        const { api, version } = apis.upload
        const current = yield* Ref.get(session)
        const query = new URLSearchParams({ api, version: String(version), method: "upload" })
        if (Option.isSome(current)) query.set("_sid", current.value.sid)
        const body = new FormData()
        body.set("path", folder)
        body.set("create_parents", "true")
        // Upload v2 silently skips an existing file with false. Omit the field to get a conflict instead.
        if (overwrite) body.set("overwrite", "true")
        body.set("file", Bun.file(file), basename(file))
        const answer = yield* envelope(step, yield* send(step, { body, query }))
        yield* succeed(step)(answer)
      }),
      // File Station answers a download with the file itself, and a refused one with the JSON envelope.
      download: (step, path) => form(apis.download, "download", { path, mode: "download" }).pipe(
        Effect.flatMap((body) => send(step, { body })),
        Effect.flatMap((response) => Effect.gen(function* () {
          if ((response.headers.get("content-type") ?? "").includes("json")) {
            yield* succeed(step)(yield* envelope(step, response))
            return yield* new DsmUnexpected({ step, cause: "a letöltés JSON-választ adott" })
          }
          if (!response.ok) return yield* new DsmUnexpected({ step, cause: response.status })
          return yield* Effect.tryPromise({ try: () => response.text(), catch: (cause) => new DsmUnreachable({ step, cause }) })
        })),
      ),
      begin: (value) => Ref.set(session, Option.some(value)),
      end: Ref.set(session, Option.none()),
    })
  }))
}
