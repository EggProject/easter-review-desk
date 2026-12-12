import { spawn } from "node:child_process"
import { addAbortListener } from "node:events"
import type { Readable, Writable } from "node:stream"
import { debugPipe } from "./debug-pipe.ts"

const defaultChrome =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

export function chromeArguments(profile: string) {
  return [
    `--user-data-dir=${profile}`,
    "--remote-debugging-pipe",
    "--enable-unsafe-extension-debugging",
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ]
}

export async function openChrome(
  profile: string,
  extension: string,
  url: string,
  signal: AbortSignal
) {
  const chrome = spawn(
    process.env.CHROME_PATH ?? defaultChrome,
    chromeArguments(profile),
    {
      stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
    }
  )
  const exited = new Promise<Error | undefined>((resolve) => {
    chrome.once("error", resolve)
    chrome.once("close", () => resolve(undefined))
  })
  const stopped = Promise.withResolvers<void>()
  const interrupt = addAbortListener(signal, () => stopped.resolve())
  let opened = false
  try {
    const send = debugPipe(
      chrome.stdio[3] as Writable,
      chrome.stdio[4] as Readable
    )
    const open = async () => {
      await send("Extensions.loadUnpacked", { path: extension })
      await send("Target.createTarget", { url })
      opened = true
    }
    const finished = exited.then((error) => {
      if (error) throw error
      if (!opened)
        throw new Error("Chrome exited before the prototype page opened")
    })
    await Promise.race([open(), finished, stopped.promise])
    await Promise.race([finished, stopped.promise])
  } finally {
    interrupt[Symbol.dispose]()
    if (
      chrome.pid !== undefined &&
      chrome.exitCode === null &&
      chrome.signalCode === null
    ) {
      chrome.kill()
    }
    await exited
  }
}
