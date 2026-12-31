import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { expect, type CDPSession } from "@playwright/test"
import { Option, Schema } from "effect"
import type { ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { watchScript } from "@easter-review-desk/browser-harness/browser/i18n/collect"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { panelUrl } from "../extension-flows/preferences-fixture.ts"
import { waitForTarget } from "../live-page-marks/panel.ts"
import type { Panel } from "../live-page-submit/panel.ts"

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({
  id: Schema.optional(Schema.Number),
  method: Schema.optional(Schema.String),
  error: Schema.optional(Schema.Struct({ message: Schema.String })),
  params: Schema.optional(Schema.Struct({
    requestId: Schema.optional(Schema.String),
    request: Schema.optional(Schema.Struct({ method: Schema.String, url: Schema.String })),
  })),
})))

export const refusal = {
  status: 400,
  body: JSON.stringify({
    _tag: "SubmissionInputRefused", reason: "missing-or-invalid-screenshot",
    message: "PRIVATE message", detail: "PRIVATE detail",
  }),
}

export const invalid = { status: 200, body: "PRIVATE invalid response" }

type Signal = ReturnType<typeof Promise.withResolvers<undefined>>
type Reply = typeof refusal
type Submit = (response: Reply) => Promise<void>
export type ReadPreferences = () => ReturnType<Panel["waitForResponse"]>
type InspectDock = (submit: Submit, readPreferences: ReadPreferences) => Promise<void>

// The native side panel is a separate Chrome target, outside Playwright's Page routing.
async function instrument(
  session: CDPSession, sessionId: string, panel: Panel, address: string, run: InspectDock,
) {
  const submitted = address + submissionsRoutes.submit + "/"
  const preferences = address + preferencesPath
  let read: { done: Signal, requestId?: string } | undefined
  const pending = new Map<number, Signal>()
  let sequence = 0
  let next: { response: Reply, done: Signal } | undefined
  const loaded = Promise.withResolvers<undefined>()
  let loads = 0

  async function send(method: string, params = {}) {
    const id = ++sequence
    const reply = Promise.withResolvers<undefined>()
    pending.set(id, reply)
    await session.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id, method, params }) })
    await reply.promise
  }

  async function readPreferences() {
    const done = Promise.withResolvers<undefined>()
    read = { done }
    const [response] = await Promise.all([panel.waitForResponse(preferences), done.promise])
    return response
  }

  function receive(event: { sessionId: string, message: string }) {
    if (event.sessionId !== sessionId) return
    const decoded = decode(event.message)
    if (Option.isNone(decoded)) return
    const { id, method, error, params } = decoded.value
    if (id !== undefined) {
      const waiting = pending.get(id)
      pending.delete(id)
      if (error) waiting?.reject(new Error(error.message))
      else waiting?.resolve(undefined)
    } else if (method === "Page.loadEventFired") {
      loads++
      loaded.resolve(undefined)
    } else if (read && method === "Network.requestWillBeSent" &&
      params?.request?.method === "GET" && params.request.url === preferences && params.requestId) {
      read.requestId = params.requestId
    } else if (read?.requestId && read.requestId === params?.requestId && method === "Network.responseReceived") {
      read.done.resolve(undefined)
      read = undefined
    } else if (method === "Fetch.requestPaused" && params?.requestId && next) {
      const { response, done } = next
      next = undefined
      if (params.request?.method !== "POST" || params.request.url !== submitted) {
        done.reject(new Error("Unexpected submission request"))
        return
      }
      void send("Fetch.fulfillRequest", {
        requestId: params.requestId,
        responseCode: response.status,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }],
        body: Buffer.from(response.body).toString("base64"),
      }).then(() => { done.resolve(undefined) }, done.reject)
    }
  }

  session.on("Target.receivedMessageFromTarget", receive)
  try {
    await send("Page.enable")
    await send("Network.enable")
    await panel.enableNetwork()
    await send("Page.addScriptToEvaluateOnNewDocument", { source: watchScript })
    // Start the measured document with the observer already installed, before the extension entry point.
    await Promise.all([loaded.promise, send("Page.reload")])
    await send("Fetch.enable", { patterns: [{ urlPattern: submitted, requestStage: "Request" }] })
    await run(response => {
      const done = Promise.withResolvers<undefined>()
      next = { response, done }
      return done.promise
    }, readPreferences)
    expect(loads).toBe(1)
  } finally {
    session.off("Target.receivedMessageFromTarget", receive)
  }
}

export async function inspectDock(
  loaded: ChromeWithExtension, panel: Panel, address: string, run: InspectDock,
) {
  const session = await loaded.context.browser()?.newBrowserCDPSession()
  if (!session) throw new Error("Missing browser CDP session")
  await withRelease(async () => {
    const { targetId } = await waitForTarget(session, panelUrl(loaded))
    const { sessionId } = await session.send("Target.attachToTarget", { targetId, flatten: false })
    await withRelease(async () => {
      await instrument(session, sessionId, panel, address, run)
    }, () => session.send("Target.detachFromTarget", { sessionId }))
  }, () => session.detach())
}
