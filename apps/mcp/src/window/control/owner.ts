import { mkdtemp, rename, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { text } from "node:stream/consumers"
import { Schema } from "effect"
import { openChromeWindow } from "./chrome-window.ts"
import { claimProfile } from "./ownership.ts"
import { contactName, WindowOptions, WindowReply, windowError } from "./protocol.ts"

const decodeOptions = Schema.decodeUnknownSync(Schema.fromJsonString(WindowOptions))
const publish = (reply: typeof WindowReply.Type) => { console.log(JSON.stringify(reply)) }

async function ownWindow() {
  const options = decodeOptions(process.argv[2])
  let release = claimProfile(options.profile)
  const waited = !release
  if (!release) {
    publish("busy")
    // Keep SQLite's blocking reservation wait off the stdio server's event loop.
    release = claimProfile(options.profile, 30000)
    if (!release) {
      publish(windowError("Hiba: a Review Desk ablaka nem érhető el."))
      return
    }
  }
  try {
    if (waited) {
      publish("reserved")
      // The caller might have focused the previous window while this claim completed.
      if (await text(process.stdin) !== "start") return
    }
    const contact = join(options.profile, contactName)
    const pendingContact = `${contact}.pending`
    const app = await openChromeWindow(options)
    if ("isError" in app) return app
    try {
      const directory = await mkdtemp("/tmp/review-desk-window-")
      try {
        const unix = join(directory, "focus")
        const server = Bun.serve({
          unix,
          async fetch() {
            try {
              await app.focus()
              return Response.json("focused")
            } catch {
              return Response.json("closed")
            }
          },
        })
        try {
          await writeFile(pendingContact, unix, { mode: 0o600 })
          await rename(pendingContact, contact)
          publish("opened")
          await app.closed
        } finally {
          await server.stop()
          await rm(contact, { force: true })
          await rm(pendingContact, { force: true })
        }
      } finally {
        await rm(directory, { recursive: true, force: true })
      }
    } finally {
      await app.close()
    }
  } finally {
    release()
  }
}

try {
  const error = await ownWindow()
  if (error) publish(error)
} catch (error) {
  publish(windowError(`Hiba: a Review Desk ablaka nem nyitható meg. ${error instanceof Error ? error.message : String(error)}`))
}
