import { Schema } from "effect"
import { startService } from "../../src/browser/service.ts"

const decodeLine = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))

export interface DeskService {
  readonly url: string
  stop(): Promise<void>
}

export async function startDeskService(): Promise<DeskService> {
  const service = await startService("apps/server/test/submissions/serve.ts")
  const { url } = decodeLine(service.line)
  return { url, stop: () => service.stop() }
}
