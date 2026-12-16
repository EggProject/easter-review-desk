import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Schema } from "effect"
import { openChromeWindow } from "./chrome-window.ts"
import { claimProfile } from "./ownership.ts"
import { WindowOptions, windowError } from "./protocol.ts"

const decodeOptions = Schema.decodeUnknownSync(Schema.fromJsonString(WindowOptions))
const publish = (reply: unknown) => { console.log(JSON.stringify(reply)) }

async function ownWindow() {
  const options = decodeOptions(process.argv[2])
  const release = claimProfile(options.profile)
  if (!release) {
    publish("busy")
    return
  }
  const contact = join(options.profile, "desk-window.socket")
  try {
    const app = await openChromeWindow(options)
    if ("isError" in app) {
      publish(app)
      return
    }
    const stop = () => { void app.close() }
    process.once("SIGTERM", stop)
    try {
      const directory = await mkdtemp("/tmp/review-desk-window-")
      try {
        const unix = join(directory, "focus")
        const server = Bun.serve({
          unix,
          async fetch(request) {
            if (request.method !== "POST") return new Response(null, { status: 405 })
            try {
              await app.focus()
              return Response.json("focused")
            } catch {
              return Response.json("closed")
            }
          },
        })
        try {
          await writeFile(contact, unix, { mode: 0o600 })
          publish("opened")
          await app.closed
        } finally {
          await server.stop()
          await rm(contact, { force: true })
        }
      } finally {
        await rm(directory, { recursive: true, force: true })
      }
    } finally {
      process.removeListener("SIGTERM", stop)
      await app.close()
    }
  } finally {
    release()
  }
}

await ownWindow().catch((error: unknown) => {
  publish(windowError(`Hiba: a Review Desk ablaka nem nyitható meg. ${error instanceof Error ? error.message : String(error)}`))
})
