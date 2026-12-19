import { mkdir } from "node:fs/promises"
import { constants } from "node:os"
import { join } from "node:path"
import { readBuild } from "../chrome/build-folder.ts"
import type { BuiltExtension } from "../chrome/build-folder.ts"
import { captureButton, checkCapture } from "../checks/capture-check.ts"
import { launchChrome, windowWidth } from "../chrome/chrome-process.ts"
import { openChromeWindow } from "../macos/chrome-window.ts"
import type { ChromeWindow } from "../macos/chrome-window.ts"
import type { InstallConfig } from "./config.ts"
import { createCuaDriver } from "../macos/cua-driver.ts"
import { loadUnpacked } from "../macos/extensions-page.ts"
import { startFixtures } from "../checks/fixtures.ts"
import { describeFailure, InstallError } from "./install-error.ts"
import { saveDeskUrl } from "../checks/options-page.ts"
import { createProfile, describeState, readProfileState, removeProfile } from "../chrome/profile.ts"
import { openSidePanel } from "../checks/side-panel.ts"
import { waitUntil } from "../chrome/wait.ts"

type Log = (line: string) => void

const profileWriteTimeoutMs = 30000

// A missing build stops the check before Chrome starts, and the profile state proves nothing was touched.
async function checkBuild(folder: string, profile: string, log: Log): Promise<BuiltExtension> {
  const before = describeState(await readProfileState(profile))
  log(`profile ${profile} before: ${before}`)
  try {
    return await readBuild(folder)
  } catch (error) {
    const after = describeState(await readProfileState(profile))
    log(`profile after the failed build check: ${after}`)
    if (before !== after) throw new InstallError(`the profile changed during the failed build check: ${before} became ${after}`, { cause: error })
    log("profile state is identical before and after the failed build check")
    throw error
  }
}

async function saveEvidence(chrome: ChromeWindow, folder: string | undefined, name: string, log: Log) {
  if (folder === undefined) return
  await mkdir(folder, { recursive: true })
  const file = join(folder, name)
  const { width, height } = await chrome.screenshot(file)
  if (width !== windowWidth) throw new InstallError(`${file} is ${String(width)} px wide, not the ${String(windowWidth)} px window`)
  log(`screenshot ${file} (${String(width)}x${String(height)})`)
}

// Every step that starts something registers its release, so a failed run still stops and removes all of it.
async function release(releases: ReadonlyArray<() => Promise<void>>) {
  for (const stop of releases.toReversed()) {
    try {
      await stop()
    } catch (error) {
      console.error(`cleanup failed: ${describeFailure(error)}`)
      process.exitCode = 1
    }
  }
}

export async function runInstallCheck(config: InstallConfig, log: Log): Promise<void> {
  const profile = await createProfile()
  const releases: Array<() => Promise<void>> = [() => removeProfile(profile)]
  // A signal skips the finally block, so the listener runs the same releases and then ends the process
  // with the exit code a shell gives to a process that a signal ended.
  let released: Promise<void> | undefined
  const releaseOnce = () => (released ??= release(releases))
  const onSignal = (signal: NodeJS.Signals) => {
    void releaseOnce().finally(() => { process.exit(128 + constants.signals[signal]) })
  }
  process.on("SIGINT", onSignal)
  process.on("SIGTERM", onSignal)
  try {
    const extension = await checkBuild(config.build, profile, log)
    log(`build ${config.build}: ${extension.name} ${extension.version}, Manifest V3`)

    const fixtures = await startFixtures(process.execPath, config.fixtures)
    releases.push(() => fixtures.stop())
    const { app, content, unrelated } = fixtures.origins
    log(`fixture origins: app ${app}, content ${content}, unrelated ${unrelated}`)

    const chromeProcess = await launchChrome(config.chrome, profile)
    releases.push(() => chromeProcess.stop())
    const chrome = await openChromeWindow(createCuaDriver(config.cuaDriver), chromeProcess.pid)
    log(`Chrome for Testing pid ${String(chrome.pid)}, window ${String(chrome.id)}`)

    const extensionId = await loadUnpacked(chrome, extension, config.build)
    log(`extension card shown: ${extension.name} ${extension.version}, id ${extensionId}, Developer mode on, action pinned to the toolbar`)
    await saveEvidence(chrome, config.evidence, "extension-install.png", log)

    await chrome.navigate(`${app}/`, [captureButton])
    await openSidePanel(chrome, extension.name, `${app}/`)
    log(`toolbar action clicked: the ${extension.name} side panel opened on ${app}/`)
    await saveEvidence(chrome, config.evidence, "installed-action.png", log)

    const saved = await saveDeskUrl(chrome, extensionId, app)
    log(`V15 saved Desk URL ${app}, read back ${saved} after reopening the options`)

    await chrome.openTab(`${content}/`, [captureButton])
    await chrome.openTab(`${unrelated}/`, [captureButton])
    for (const role of ["app", "content", "unrelated"] as const) {
      log(`V15 ${await checkCapture(chrome, fixtures, role)}`)
    }
    // Chrome writes the settings to the profile a few seconds after the change, so this waits for them.
    const installed = await waitUntil("Chrome to write the loaded extension to the profile", async () => {
      const state = await readProfileState(profile)
      return state.developerMode && state.extensions.includes(extensionId) ? state : undefined
    }, profileWriteTimeoutMs)
    log(`profile ${profile} after the install: ${describeState(installed)}`)
    log("install-check passed")
  } finally {
    process.off("SIGINT", onSignal)
    process.off("SIGTERM", onSignal)
    await releaseOnce()
  }
}
