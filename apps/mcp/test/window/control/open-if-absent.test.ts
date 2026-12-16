import { access, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { openDeskWindowIfAbsent } from "../../../src/window/control/open.ts"
import { claimProfile } from "../../../src/window/control/ownership.ts"
import { contactName, windowError } from "../../../src/window/control/protocol.ts"

const address = "http://127.0.0.1/?review=first"
const fake = fileURLToPath(new URL("../launch/fake-chrome.ts", import.meta.url))
const bootstrap = new URL("../../../src/window/launch/blank.html", import.meta.url).href

it.live("opens once for simultaneous calls, leaves a live window alone, and reopens after its target is destroyed", () =>
  Effect.promise(async () => {
    const profile = await mkdtemp(join(tmpdir(), "desk-window-"))
    const other = "http://127.0.0.1/?review=other"
    const routes: string[] = []
    const destroyTarget = Promise.withResolvers<string>()
    const shuttingDown = Promise.withResolvers<undefined>()
    const releaseChrome = Promise.withResolvers<undefined>()
    const finish = Promise.withResolvers<undefined>()
    const server = Bun.serve({
      hostname: "127.0.0.1", port: 0,
      async fetch(request) {
        if (new URL(request.url).pathname === "/shutdown") {
          shuttingDown.resolve(undefined)
          await releaseChrome.promise
          return new Response()
        }
        const route = await request.text()
        routes.push(route)
        if (route === address) return new Response(await destroyTarget.promise)
        await finish.promise
        return new Response()
      },
    })
    let reopen: ReturnType<typeof openDeskWindowIfAbsent> | undefined
    try {
      async function optionsFor(route: string, name: string) {
        const executable = join(profile, name)
        const command = [process.execPath, fake, profile, route, bootstrap, "owner", server.url.href]
          .map((arg) => `'${arg.replaceAll("'", "'\\''")}'`).join(" ")
        await writeFile(executable, `#!/bin/sh\nexec ${command}\n`, { mode: 0o700 })
        return { address: route, profile, extensionPath: profile, executable }
      }
      const options = await optionsFor(address, "chrome")
      const later = await optionsFor(other, "chrome-later")
      const replies = await Promise.all([openDeskWindowIfAbsent(options), openDeskWindowIfAbsent(options)])
      expect(replies.map((reply) => typeof reply === "string" ? reply : reply.content[0].text).toSorted())
        .toEqual(["already-open", "opened"])
      expect(await openDeskWindowIfAbsent(later)).toBe("already-open")
      await expect.poll(() => routes).toEqual([address])

      destroyTarget.resolve("destroy")
      await shuttingDown.promise
      reopen = openDeskWindowIfAbsent(later)
      const contact = join(profile, contactName)
      await Promise.race([
        reopen.then((reply) => { throw new Error(`Request returned during shutdown: ${JSON.stringify(reply)}`) }),
        expect.poll(() => access(contact).then(() => true, () => false)).toBe(false),
      ])
      const reservation = claimProfile(profile)
      reservation?.()
      expect(reservation).toBeUndefined()
      expect(routes).toEqual([address])

      releaseChrome.resolve(undefined)
      expect(await reopen).toBe("opened")
      await expect.poll(() => routes).toEqual([address, other])
    } finally {
      destroyTarget.resolve("")
      releaseChrome.resolve(undefined)
      finish.resolve(undefined)
      try {
        await reopen
        await expect.poll(() => {
          const release = claimProfile(profile)
          release?.()
          return Boolean(release)
        }).toBe(true)
      } finally {
        try {
          await server.stop(true)
        } finally {
          await rm(profile, { recursive: true, force: true })
        }
      }
    }
  }))

it.live("returns the launch error for a missing Chrome and for an invalid address", () =>
  Effect.promise(async () => {
    const profile = await mkdtemp(join(tmpdir(), "desk-window-"))
    try {
      const options = { address, profile, extensionPath: profile, executable: join(profile, "missing-chrome") }
      expect(await openDeskWindowIfAbsent(options)).toEqual(windowError("Hiba: a Review Desk felülete Chrome-ot kíván"))
      expect(await openDeskWindowIfAbsent({ ...options, address: "file:///desk" })).toEqual(windowError(
        "Hiba: a Review Desk ablaka nem nyitható meg. The Desk address must be an HTTP or HTTPS URL",
      ))
    } finally {
      await rm(profile, { recursive: true, force: true })
    }
  }))
