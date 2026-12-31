import { Refused, ReviewNotFound } from "@easter-review-desk/http-contract/reviews/responses"
import { SubmissionInputRefused } from "@easter-review-desk/http-contract/submissions/responses"
import type { ServerFailure } from "@easter-review-desk/translations/server"
import { Schema } from "effect"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import { errorText } from "@easter-review-desk/review-state/lib/feedback"
import { failureOf, responseError } from "@easter-review-desk/review-state/lib/response-error"
import { testTranslations } from "@easter-review-desk/i18n/testing"

const encodeFailure = Schema.encodeSync(Schema.Union([Refused, ReviewNotFound, SubmissionInputRefused]))
const privateFields = { message: "PRIVATE message", detail: "PRIVATE detail" }

async function expectFeedback(error: unknown, failure: ServerFailure, hungarian: string, english: string) {
  expect(failureOf(error)).toMatchObject(failure)
  const translations = await testTranslations("hu")
  const feedback = errorText(error)
  const initial = renderToStaticMarkup(feedback)
  expect(initial).not.toContain("PRIVATE")
  expect(initial).toBe(hungarian)
  await translations.changeLanguage("en")
  const updated = renderToStaticMarkup(feedback)
  expect(updated).not.toContain("PRIVATE")
  expect(updated).toBe(english)
}

for (const [failure, status, hungarian, english] of [
  [
    new Refused({ reason: "status" }), 409,
    "A tétel jelenlegi állapotában ez a művelet nem végezhető el.",
    "This action is unavailable in the item’s current state.",
  ],
  [
    new SubmissionInputRefused({ reason: "missing-or-invalid-screenshot", message: privateFields.message }), 400,
    "A jelölés képe hiányzik vagy hibás.",
    "The image for this mark is missing or invalid.",
  ],
  [
    new ReviewNotFound({ reason: "missing-review", reviewId: "PRIVATE identifier" }), 404,
    "A keresett tétel nem található.",
    "The requested item could not be found.",
  ],
] as const) {
  it(`translates a typed ${failure._tag} after a language change`, async () => {
    await expectFeedback(failure, failure, hungarian, english)
  })

  it(`discards private ${failure._tag} response text in both languages`, async () => {
    const response = Response.json({ ...encodeFailure(failure), ...privateFields }, { status })
    await expectFeedback(await responseError(response), failure, hungarian, english)
  })
}

it.each([
  ["unknown code", { _tag: "Refused", reason: "PRIVATE code", ...privateFields }],
  ["unknown submission code", { _tag: "SubmissionInputRefused", reason: "PRIVATE code", ...privateFields }],
  ["unknown error", { _tag: "PRIVATE error", ...privateFields }],
  ["plain text", "PRIVATE response body"],
] as const)("shows only the HTTP status for %s", async (_, body) => {
  const response = typeof body === "string" ? new Response(body, { status: 503 }) : Response.json(body, { status: 503 })
  await expectFeedback(await responseError(response), { _tag: "RequestFailed", status: 503 },
    "A kérés sikertelen (HTTP 503).", "The request failed (HTTP 503).")
})

it("keeps unrecognized exception messages private", async () => {
  await expectFeedback(new Error(privateFields.message), { _tag: "Unavailable" },
    "A művelet sikertelen. Próbáld újra.", "The action failed. Try again.")
})

it("keeps parser diagnostics private", async () => {
  await expectFeedback(new SyntaxError("PRIVATE response body"), { _tag: "InvalidResponse" },
    "A szerver válasza hibás.", "The server returned an invalid response.")
})

it("keeps schema diagnostics private", async () => {
  const decoded = Schema.decodeUnknownResult(Refused)({ _tag: "Refused", reason: "PRIVATE code" })
  if (decoded._tag === "Success") throw new Error("Unexpectedly decoded an unknown refusal")
  await expectFeedback(decoded.failure, { _tag: "InvalidResponse" },
    "A szerver válasza hibás.", "The server returned an invalid response.")
})
