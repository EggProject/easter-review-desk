import { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { SubmitRequest } from "@easter-review-desk-mcp/contract/http/submissions/requests"
import { expect, type BrowserContext } from "@playwright/test"
import { Schema } from "effect"

const decodeInput = Schema.decodeUnknownSync(SubmitRequest)
const decodeSubmission = Schema.decodeUnknownSync(Submission)

export async function seedAssignedSubmission(
  context: BrowserContext,
  serviceUrl: string,
  targets = { sessionId: "s-coord", issueKey: "SHOP-101" },
): Promise<Submission> {
  const sample = await context.request.get(`${serviceUrl}/probe/cart`)
  expect(sample.status()).toBe(200)
  const payload = decodeInput(await sample.json())
  const creation = await context.request.post(`${serviceUrl}/api/submissions/`, {
    data: { ...payload, ...targets },
  })
  expect(creation.status(), await creation.text()).toBe(200)
  return decodeSubmission(await creation.json())
}
