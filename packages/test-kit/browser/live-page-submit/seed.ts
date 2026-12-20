import { submissionsRoutes } from "@easter-review-desk-mcp/contract/http/submissions/group"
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
  input?: unknown,
): Promise<Submission> {
  if (input === undefined) {
    const sample = await context.request.get(`${serviceUrl}/probe/cart`)
    expect(sample.status()).toBe(200)
    input = await sample.json()
  }
  const payload = decodeInput(input)
  const creation = await context.request.post(`${serviceUrl}${submissionsRoutes.submit}/`, {
    data: { ...payload, ...targets },
  })
  expect(creation.status(), await creation.text()).toBe(200)
  return decodeSubmission(await creation.json())
}
