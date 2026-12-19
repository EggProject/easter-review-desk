import { setTimeout } from "node:timers/promises"
import { InstallError } from "../cli/install-error.ts"

const pollIntervalMs = 100

// Polls a state that has no event to wait on, such as a window that opens in the browser process.
export async function waitUntil<T>(description: string, probe: () => Promise<T | undefined>, timeoutMs: number): Promise<T> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await probe()
    if (value !== undefined) return value
    if (Date.now() >= deadline) throw new InstallError(`timed out after ${String(timeoutMs)} ms waiting for ${description}`)
    await setTimeout(pollIntervalMs)
  }
}
