import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { Refused } from "@easter-review-desk/http-contract/reviews/responses"
import { SubmissionInputRefused } from "@easter-review-desk/http-contract/submissions/responses"
import { afterEach, expect, it } from "@effect/vitest"
import { vi } from "vitest"
import { createTranslations, getI18n, setI18n } from "../src/react.ts"
import { serverText } from "@easter-review-desk/translations/server"

const previous = getI18n()
afterEach(() => {
  vi.restoreAllMocks()
  setI18n(previous)
})

const submissionKeys = {
  "missing-or-invalid-screenshot": "server.submission.screenshot",
  "empty-assignment-target": "server.submission.target",
} as const

const failures = [
  ...Refused.fields.reason.literals.map(reason => ({
    failure: { _tag: "Refused", reason } as const,
    key: `server.refused.${reason}` as const,
  })),
  ...SubmissionInputRefused.fields.reason.literals.map(reason => ({
    failure: { _tag: "SubmissionInputRefused", reason } as const,
    key: submissionKeys[reason],
  })),
  { failure: { _tag: "ReviewNotFound" }, key: "server.reviewNotFound" },
  { failure: { _tag: "InvalidResponse" }, key: "server.invalidResponse" },
  { failure: { _tag: "RequestFailed", status: 503 }, key: "server.requestFailed" },
  { failure: { _tag: "Unavailable" }, key: "server.unavailable" },
] as const

for (const language of Language.literals) {
  it.each(failures)(`selects and translates $key in ${language}`, async ({ failure, key }) => {
    const translations = await createTranslations(language, { lang: "" })
    const translate = vi.spyOn(translations, "t")
    const text = serverText(translations.t, failure)

    expect(translate.mock.calls.map(call => call[0])).toEqual([key])
    expect(translations.exists(key, { lng: language })).toBe(true)
    expect(translate).toHaveReturnedWith(text)
    expect(text.trim()).not.toBe("")
    expect(text).not.toBe(key)
  })
}
