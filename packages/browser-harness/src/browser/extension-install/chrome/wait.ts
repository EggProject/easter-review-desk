import { inspect } from "node:util"
import { describeFailure, InstallError } from "../cli/install-error.ts"

export type Subscribe = (changed: () => void, failed: (error: Error) => void) => () => void

export async function waitUntil<T>(
  probe: () => Promise<T | undefined>,
  subscribe: Subscribe,
  ready: (value: T) => boolean = () => true,
): Promise<T> {
  let last = "<no sample>"
  async function read() {
    const value = await probe()
    last = inspect(value)
    return value !== undefined && ready(value) ? value : undefined
  }
  try {
    const initial = await read()
    if (initial !== undefined) return initial

    const failure = Promise.withResolvers<never>()
    let wake = Promise.withResolvers<undefined>()
    const stop = subscribe(() => { wake.resolve(undefined) }, failure.reject)
    try {
      // Read again after subscribing. Changes during a read wake the next iteration.
      for (;;) {
        const value = await Promise.race([read(), failure.promise])
        if (value !== undefined) return value
        await Promise.race([wake.promise, failure.promise])
        wake = Promise.withResolvers<undefined>()
      }
    } finally {
      stop()
    }
  } catch (cause) {
    throw new InstallError(`${describeFailure(cause)}. Last observed value: ${last}`, { cause })
  }
}
