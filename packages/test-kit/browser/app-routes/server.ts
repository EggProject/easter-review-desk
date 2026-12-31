import { Schema } from "effect"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"

const decodeLine = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))

export async function startDeskServer(bundle: string, folder?: string) {
  const service = await startService("apps/server/test/app-routes/browser.ts", folder ? [bundle, folder] : [bundle])
  try {
    return { url: decodeLine(service.line).url, stop: () => service.stop() }
  } catch (error) {
    await service.stop()
    throw error
  }
}
