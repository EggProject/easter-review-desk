import { Effect, Schema } from "effect"
import { openPreferencesServer } from "../auth/preferences/server.ts"
import { openQueryHttp } from "../queries/http.ts"
import { openSubmissionHttp } from "../submissions/http.ts"

interface RecordedRequest {
  readonly method: "POST" | "GET" | "PATCH"
  readonly path: string
  readonly body?: Record<string, string>
  readonly key?: string
  readonly session?: string
}

const response = Effect.fnUntraced(function* (value: Response) {
  const contentType = value.headers.get("content-type")
  const body = yield* Effect.promise(() => contentType === "application/octet-stream"
    ? value.arrayBuffer().then((bytes) => Buffer.from(bytes).toString("base64"))
    : value.text())
  return { status: value.status, contentType, body }
})

export const openReleaseServer = Effect.fnUntraced(function* (folder: string) {
  const queries = yield* openQueryHttp
  const submissions = yield* openSubmissionHttp(folder)
  return yield* openPreferencesServer(folder, undefined, (incoming) => {
    const { pathname } = new URL(incoming.url)
    return pathname.startsWith("/api/submissions/") || pathname.startsWith("/api/media/")
      ? submissions.handler(incoming)
      : queries.handler(incoming)
  })
})

// The v0.61.0 fixture was issued with these synthetic inputs under the reserved .invalid domain.
const credential = (name: string) => `v0.61.0/${name}@example.invalid`

export const releaseResponses = Effect.fnUntraced(function* (
  server: Pick<Effect.Success<ReturnType<typeof openPreferencesServer>>, "request" | "url"> & {
    readonly auth?: Effect.Success<ReturnType<typeof openPreferencesServer>>["auth"]
  },
  reviewId: string,
  submissionId: string,
  mediaPath: string,
) {
  const { auth, url } = server
  const password = credential("account")
  const email = "classic@example.invalid"
  const login = auth
    ? yield* Effect.promise(() => auth.api.signInEmail({ body: { email, password }, asResponse: true }))
    : yield* server.request("/api/auth/sign-in/email", {
      method: "POST", headers: { origin: url, "content-type": "application/json" }, body: JSON.stringify({ email, password }),
    })
  const cookie = Schema.decodeUnknownSync(Schema.NonEmptyString)(login.headers.get("set-cookie")?.split(";")[0])
  const preferences = "/api/preferences"
  const review = `/api/reviews/${reviewId}`
  const assignment = `/api/submissions/${submissionId}/assignment`
  const requests: Record<string, RecordedRequest> = {
    locked: { method: "POST", path: "/api/auth/sign-in/email", body: { email: "unset@example.invalid", password: "generated" } },
    classic: { method: "GET", path: preferences, key: "classic" },
    current: { method: "GET", path: preferences, key: "current" },
    unset: { method: "GET", path: preferences, key: "unset" },
    anonymous: { method: "GET", path: preferences },
    forbidden: { method: "PATCH", path: preferences, key: "classic", body: { theme: "eggproject" } },
    invalid: { method: "PATCH", path: preferences, session: email, body: { theme: "unknown" } },
    original: { method: "GET", path: preferences, session: email },
    update: { method: "PATCH", path: preferences, session: email, body: { mode: "light" } },
    updated: { method: "GET", path: preferences, session: email },
    anonymousReview: { method: "GET", path: review },
    anonymousMedia: { method: "GET", path: mediaPath },
    anonymousAssignment: { method: "PATCH", path: assignment, body: { issueKey: "SHOP-201" } },
    keyReview: { method: "GET", path: review, key: "classic" },
    review: { method: "GET", path: review, session: email },
    missing: { method: "GET", path: "/api/reviews/missing", session: email },
    decision: { method: "GET", path: "/api/decisions/D-0001", session: email },
    screenshot: { method: "GET", path: mediaPath, session: email },
    badAssignment: { method: "PATCH", path: assignment, session: email, body: { issueKey: "" } },
    assign: { method: "PATCH", path: assignment, session: email, body: { sessionId: "review-session", issueKey: "SHOP-101" } },
  }
  const responses = yield* Effect.forEach(Object.entries(requests), ([name, entry]) => Effect.gen(function* () {
    const { method, path, body } = entry
    const headers = new Headers()
    if (entry.key) headers.set("x-api-key", credential(entry.key))
    if (entry.session) headers.set("cookie", cookie)
    if (body) headers.set("content-type", "application/json")
    const loginAttempt = path === "/api/auth/sign-in/email"
    if (loginAttempt || (entry.session && body)) headers.set("origin", url)
    const result = yield* server.request(path, {
      method, headers, ...(body && { body: JSON.stringify(loginAttempt ? { ...body, password } : body) }),
    })
    return [name, yield* response(result)] as const
  }))
  return { requests, responses: Object.fromEntries(responses) }
})
