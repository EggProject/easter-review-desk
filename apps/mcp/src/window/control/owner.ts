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
      // The caller might have reached the previous owner while this claim completed.
      if (await text(process.stdin) !== "start") return
    }
    const contact = join(options.profile, contactName)
    const pendingContact = `${contact}.pending`
    const directory = await mkdtemp("/tmp/review-desk-window-")
    try {
      let stopAccepting: (() => Promise<void>) | undefined
      // A passive probe treats the listening socket as proof of a live Desk target.
      const app = await openChromeWindow(options, undefined, () => stopAccepting?.())
      if ("isError" in app) return app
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
        let stopping: Promise<void> | undefined
        const stop = () => stopping ??= server.stop(true)
        stopAccepting = stop
        try {
          await writeFile(pendingContact, unix, { mode: 0o600 })
          await rename(pendingContact, contact)
          publish("opened")
          await app.closing
        } finally {
          await stop()
          await rm(contact, { force: true })
          await rm(pendingContact, { force: true })
        }
      } finally {
        await app.close()
      }
    } finally {
      await rm(directory, { recursive: true, force: true })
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
