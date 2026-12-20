import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { Schema } from "effect"
import { describeFailure, InstallError } from "../cli/install-error.ts"
import { installation } from "../settings.ts"

export type Role = "app" | "content" | "unrelated"

const { reportTimeoutMs } = installation.waits

const report = Schema.Struct({
  id: Schema.NonEmptyString,
  reply: Schema.Literals(["captured", "refused", "capture-failed", "ready", "timeout"]),
  image: Schema.NullOr(Schema.Struct({ bytes: Schema.Int, width: Schema.Int, height: Schema.Int })),
})

// The lines the fixture entry of the test kit prints: the origins first, then one line per report.
const line = Schema.Union([
  Schema.Struct({ origins: Schema.Struct({ app: Schema.String, content: Schema.String, unrelated: Schema.String }) }),
  Schema.Struct({ role: Schema.Literals(["app", "content", "unrelated"]), report }),
])

const decodeLine = Schema.decodeUnknownSync(Schema.fromJsonString(line))

export type Report = typeof report.Type

export interface Fixtures {
  readonly origins: Readonly<Record<Role, string>>
  // Call before the action that makes the page report, then await the result after it.
  nextReport(role: Role): Promise<Report>
  stop(): Promise<void>
}

interface Waiter {
  readonly role: Role
  resolve(report: Report): void
  reject(error: InstallError): void
}

export function startFixtures(runtime: string, entry: string): Promise<Fixtures> {
  const child = spawn(runtime, [entry], { stdio: ["ignore", "pipe", "inherit"] })
  const exited = Promise.withResolvers<undefined>()
  let ended: InstallError | undefined
  const waiters = new Set<Waiter>()

  function stop() {
    if (child.exitCode === null && child.signalCode === null) child.kill()
    return exited.promise
  }

  function nextReport(role: Role) {
    if (ended) return Promise.reject(ended)
    return new Promise<Report>((resolveReport, rejectReport) => {
      const waiter: Waiter = {
        role,
        resolve: (reported) => {
          clearTimeout(timer)
          waiters.delete(waiter)
          resolveReport(reported)
        },
        reject: (error) => {
          clearTimeout(timer)
          waiters.delete(waiter)
          rejectReport(error)
        },
      }
      const timer = setTimeout(() => {
        waiter.reject(new InstallError(`the ${role} fixture origin got no capture report within ${String(reportTimeoutMs)} ms`))
      }, reportTimeoutMs)
      waiters.add(waiter)
    })
  }

  return new Promise((resolveFixtures, rejectFixtures) => {
    let started = false
    createInterface({ input: child.stdout }).on("line", (text) => {
      let decoded: typeof line.Type
      try {
        decoded = decodeLine(text)
      } catch (error) {
        const failure = new InstallError(`the fixture origins printed an unreadable line: ${describeFailure(error)}`, { cause: error })
        // Before the origins are known no caller holds a stop function, so the child is stopped here.
        if (!started) child.kill()
        rejectFixtures(failure)
        for (const waiter of waiters) waiter.reject(failure)
        return
      }
      if ("origins" in decoded) {
        started = true
        resolveFixtures({ origins: decoded.origins, nextReport, stop })
        return
      }
      for (const waiter of waiters) {
        if (waiter.role === decoded.role) waiter.resolve(decoded.report)
      }
    })
    child.once("error", (cause) => {
      rejectFixtures(new InstallError(`cannot start the fixture origins with ${runtime}: ${cause.message}`, { cause }))
    })
    // Drain any last report buffered on stdout before rejecting unanswered requests.
    child.once("close", () => {
      ended = new InstallError(started ? "the fixture origins stopped" : "the fixture origins ended before they reported their ports")
      if (!started) rejectFixtures(ended)
      for (const waiter of waiters) waiter.reject(ended)
      exited.resolve(undefined)
    })
  })
}
