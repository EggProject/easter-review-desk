import { expect, type APIRequestContext } from "@playwright/test"
import { test as base } from "../../src/browser/pinned-theme.ts"
import { Schema } from "effect"
import { startService } from "../../src/browser/service.ts"
import type { FixtureCase } from "./cases.ts"

const decodeLine = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))

export const test = base.extend<{ deskUrl: string }>({
  deskUrl: async ({}, use) => {
    const service = await startService("apps/server/test/decision-history/serve.ts")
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
