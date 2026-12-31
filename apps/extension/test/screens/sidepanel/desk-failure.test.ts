import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations, getI18n, setI18n } from "@easter-review-desk/i18n/react"
import { afterEach, expect, it } from "@effect/vitest"
import type { DeskFailure } from "@easter-review-desk/extension-sign-in/desk-failure"
import { deskFailureText } from "@easter-review-desk/extension-sign-in/desk-failure"

const previous = getI18n()
afterEach(() => { setI18n(previous) })

const keys = {
  MissingDeskAddress: "extension:error.missingDeskAddress",
  InvalidDeskAddress: "extension:error.invalidDeskAddress",
  UnreadableSettings: "extension:error.unreadableSettings",
  ConnectionChanged: "extension:error.connectionChanged",
  ServerUnavailable: "extension:error.serverUnavailable",
  UnreadableResponse: "extension:error.unreadableResponse",
  SubmissionFailed: "extension:error.submissionFailed",
  StreamUnavailable: "extension:error.streamUnavailable",
  StreamInterrupted: "extension:error.streamInterrupted",
  MissingSnapshot: "extension:error.missingSnapshot",
  Unauthorized: "extension:error.unauthorized",
  StreamFailed: "extension:error.streamFailed",
  InvalidResponse: "common:server.invalidResponse",
  RequestFailed: "common:server.requestFailed",
  SubmissionInputRefused: "common:server.submission.screenshot",
} as const satisfies Record<DeskFailure["_tag"], string>

const cases = [
  { _tag: "MissingDeskAddress" },
  { _tag: "InvalidDeskAddress" },
  { _tag: "UnreadableSettings" },
  { _tag: "ConnectionChanged" },
  { _tag: "ServerUnavailable" },
  { _tag: "UnreadableResponse" },
  { _tag: "SubmissionFailed", status: 503 },
  { _tag: "StreamUnavailable" },
  { _tag: "StreamInterrupted" },
  { _tag: "MissingSnapshot" },
  { _tag: "Unauthorized" },
  { _tag: "StreamFailed", status: 503 },
  { _tag: "InvalidResponse" },
  { _tag: "RequestFailed", status: 412 },
  { _tag: "SubmissionInputRefused", reason: "missing-or-invalid-screenshot" },
  { _tag: "SubmissionInputRefused", reason: "empty-assignment-target" },
] as const satisfies readonly DeskFailure[]

it.each(Language.literals)("renders every Desk failure from the %s catalogue", async language => {
  const translations = await createTranslations(language, { lang: "" })
  expect(new Set(cases.map(item => item._tag))).toEqual(new Set(Object.keys(keys)))
  for (const failure of cases) {
    const key = failure._tag === "SubmissionInputRefused" && failure.reason === "empty-assignment-target"
      ? "common:server.submission.target" : keys[failure._tag]
    expect(translations.exists(key, { lng: language }), key).toBe(true)
    const actual = deskFailureText(translations.t, failure)
    const [namespace, path] = key.split(":")
    if (!namespace || !path) throw new Error("Invalid key " + key)
    const value: unknown = translations.getResource(language, namespace, path)
    if (typeof value !== "string" || !value.trim()) throw new Error("Missing message for " + key)
    const expected = "status" in failure ? value.replace("{{status}}", String(failure.status)) : value
    expect(actual, failure._tag).toBe(expected)
  }
})
