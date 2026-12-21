import { mkdtemp, realpath, rm, stat } from "node:fs/promises"
import type { Server } from "node:http"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import process from "node:process"
import { openChrome } from "./lib/chrome.ts"
import { closeServer, serve, staticServer } from "./lib/static-files.ts"

async function requireFile(directory: string, file: string, build: string) {
  const path = resolve(directory, file)
  const entry = await stat(path, { throwIfNoEntry: false })
  if (!entry?.isFile()) throw new Error(`Missing ${path}. Run ${build}.`)
}

export async function main(
  prototype = "../prototype/dist",
  extension = ".output/chrome-mv3",
  removeProfile = rm,
  settings = false
) {
  try {
    return await launch(prototype, extension, removeProfile, settings)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    return 1
  }
}

async function launch(
  prototype: string,
  extension: string,
  removeProfile: typeof rm,
  settings: boolean
) {
  const stop = new AbortController()
  const interrupt = () => stop.abort()
  process.on("SIGINT", interrupt)
  process.on("SIGTERM", interrupt)
  let profile: string | undefined
  let server: Server | undefined
  try {
    await requireFile(
      prototype,
      "index.html",
      '"npm run build" in docs/prototype'
    )
    await requireFile(
      extension,
      "manifest.json",
      '"npm run build" in docs/extension'
    )
    server = staticServer(await realpath(prototype))
    const url = await serve(server)
    profile = await mkdtemp(join(tmpdir(), "review-desk-chrome-"))
    stop.signal.throwIfAborted()
    await openChrome(
      profile,
      resolve(extension),
      settings ? url + "?screen=extension" : url,
      stop.signal
    )
    return 0
  } catch (error) {
    if (stop.signal.aborted) return 0
    console.error(error instanceof Error ? error.message : error)
    return 1
  } finally {
    try {
      await closeServer(server)
    } finally {
      try {
        if (profile)
          await removeProfile(profile, { recursive: true, force: true })
      } finally {
        process.off("SIGINT", interrupt)
        process.off("SIGTERM", interrupt)
      }
    }
  }
}

if (import.meta.main) {
  process.exitCode = await main(
    undefined,
    undefined,
    rm,
    process.argv.includes("--settings")
  )
}
