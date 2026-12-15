import { Schema } from "effect"
import { startService, type StartedService } from "../../src/browser/service.ts"

const ServeLine = Schema.Struct({ url: Schema.String })
const decodeLine = Schema.decodeUnknownSync(ServeLine)

export interface DeskServer {
  readonly url: string
  stop(): Promise<void>
}

export async function startDeskServer(bundle: string): Promise<DeskServer> {
  process.env["APP_ROUTES_BUNDLE"] = bundle
  let service: StartedService
  try {
    service = await startService("packages/test-kit/browser/app-routes/serve.ts")
  } finally {
    delete process.env["APP_ROUTES_BUNDLE"]
  }
  const { url } = decodeLine(service.line)
  return { url, stop: () => service.stop() }
}
