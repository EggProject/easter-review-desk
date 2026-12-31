import { expect, type APIRequestContext } from "@playwright/test"
import { test as base } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { Schema } from "effect"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import type { FixtureCase } from "@easter-review-desk/test-fixtures/browser/decision-history/cases"

const decodeLine = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))

export const test = base.extend<{ deskUrl: string }>({
  deskUrl: async ({}, use) => {
    const service = await startService("apps/server/test/decision-history/browser.ts")
    try {
      await use(decodeLine(service.line).url)
    } finally {
      await service.stop()
    }
  },
})

export async function seed(request: APIRequestContext, origin: string, scenario: FixtureCase): Promise<unknown> {
  const response = await request.post(`${origin}/fixture/${scenario}`)
  await expect(response).toBeOK()
  return response.json()
}
