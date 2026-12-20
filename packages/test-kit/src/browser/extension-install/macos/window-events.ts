import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import type { Subscribe } from "../chrome/wait.ts"
import { InstallError } from "../cli/install-error.ts"
import { installation } from "../settings.ts"

const script = fileURLToPath(new URL("./window-events.swift", import.meta.url))

export function windowEvents(pid: number): Subscribe {
  return (changed, failed) => {
    const child = spawn(installation.driver.swift, [script, String(pid)], { stdio: ["ignore", "pipe", "inherit"] })
    child.stdout.on("data", changed)
    child.once("error", failed)
    child.once("close", () => { failed(new InstallError("Chrome window observer stopped unexpectedly")) })
    return () => {
      child.stdout.off("data", changed)
      if (child.exitCode === null && child.signalCode === null) child.kill()
    }
  }
}
