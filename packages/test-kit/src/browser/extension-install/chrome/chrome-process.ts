import { spawn } from "node:child_process"
import { setTimeout } from "node:timers/promises"
import { InstallError } from "../cli/install-error.ts"
import { installation } from "../settings.ts"

const { chrome } = installation
export const windowWidth = chrome.width
const { stopTimeoutMs } = installation.waits

export interface ChromeProcess {
  readonly pid: number
  stop(): Promise<void>
}

// No debugging port and no extension flag: the extension has to arrive through the extensions page.
export function chromeArguments(profile: string): ReadonlyArray<string> {
  return [
    `--user-data-dir=${profile}`,
    `--profile-directory=${installation.profile.directory}`,
    ...(chrome.noFirstRun ? ["--no-first-run"] : []),
    ...(chrome.noDefaultBrowserCheck ? ["--no-default-browser-check"] : []),
    ...(chrome.mockKeychain ? ["--use-mock-keychain"] : []),
    ...(chrome.basicPasswordStore ? ["--password-store=basic"] : []),
    ...(chrome.disableTranslate ? ["--disable-features=Translate"] : []),
    `--window-size=${String(windowWidth)},${String(chrome.height)}`,
    "about:blank",
  ]
}

export function launchChrome(binary: string, profile: string): Promise<ChromeProcess> {
  const child = spawn(binary, chromeArguments(profile), { stdio: "ignore" })
  const exited = new Promise<void>((done) => {
    child.once("exit", () => { done() })
  })

  async function stop() {
    if (child.exitCode !== null || child.signalCode !== null) return
    child.kill("SIGTERM")
    const timer = new AbortController()
    const stopped = await Promise.race([
      exited.then(() => true),
      setTimeout(stopTimeoutMs, false, { signal: timer.signal }).catch(() => false),
    ])
    timer.abort()
    if (stopped) return
    child.kill("SIGKILL")
    await exited
  }

  return new Promise((resolveLaunch, rejectLaunch) => {
    child.once("error", (cause) => {
      rejectLaunch(new InstallError(`cannot start Chrome for Testing at ${binary}: ${cause.message}`, { cause }))
    })
    child.once("spawn", () => {
      if (child.pid === undefined) {
        rejectLaunch(new InstallError(`Chrome for Testing at ${binary} started without a process id`))
        return
      }
      resolveLaunch({ pid: child.pid, stop })
    })
  })
}
