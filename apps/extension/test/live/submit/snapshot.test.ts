import { keyConnection } from "@/config/key.ts"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { config } from "@/config/settings.ts"
import { expect, it, vi } from "@effect/vitest"
import { saveServerAddress } from "@easter-review-desk/extension-sign-in/address-storage"
import type { DeskFailure } from "@easter-review-desk/extension-sign-in/desk-failure"
import { watchDeskChoices } from "@easter-review-desk/tab-drafts/snapshot"
import { fakeStorage } from "../../support/fake-storage.ts"

const snapshot = {
  kind: "snapshot",
  state: {
    reviews: [],
    decisions: [],
    submissions: [],
    sessions: [{ id: "s-coord", folder: "" }, { id: "s-w27", folder: "" }],
    issues: [{ key: "SHOP-101", title: "" }, { key: "kosár árfelirat javítása", title: "" }],
  },
}

function streamOf(
  chunks: readonly string[],
  options: { open?: boolean; onCancel?: () => void } = {},
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      if (options.open !== true) controller.close()
    },
    cancel() {
      options.onCancel?.()
    },
  })
}

it("reads choices across chunks and refreshes the snapshot after a committed assignment", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100/path")
  const frame = `data: ${JSON.stringify(snapshot)}\n\n`
  const cancelled = vi.fn()
  const updated = { ...snapshot, state: { ...snapshot.state, sessions: [{ id: "s-new", folder: "" }] } }
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(streamOf([frame.slice(0, 17), frame.slice(17), assignment], {
      open: true, onCancel: cancelled,
    })))
    .mockResolvedValueOnce(new Response(streamOf([`data: ${JSON.stringify(updated)}\n\n`], {
      open: true, onCancel: cancelled,
    })))
  const controller = new AbortController()
  const choices = vi.fn().mockImplementationOnce(() => undefined).mockImplementationOnce(() => {
    controller.abort()
  })
  const onError = vi.fn()
  await watchDeskChoices(keyConnection(storage), { onChoices: choices, onError }, controller.signal, fetchImpl)
  expect(choices).toHaveBeenNthCalledWith(1, {
    sessions: ["s-coord", "s-w27"],
    issues: ["SHOP-101", "kosár árfelirat javítása"],
  })
  expect(choices).toHaveBeenNthCalledWith(2, {
    sessions: ["s-new"],
    issues: ["SHOP-101", "kosár árfelirat javítása"],
  })
  expect(fetchImpl.mock.calls[0]?.[0]).toBe(`http://127.0.0.1:4100${eventsRoutes.stream}`)
  expect(fetchImpl.mock.calls[0]?.[0]).toBe("http://127.0.0.1:4100/api/events")
  expect(fetchImpl.mock.calls[0]?.[1]?.headers).toStrictEqual({ accept: "text/event-stream" })
  expect(fetchImpl.mock.calls[0]?.[1]?.redirect).toBe("error")
  expect(fetchImpl).toHaveBeenCalledTimes(2)
  expect(cancelled).toHaveBeenCalledTimes(2)
  expect(onError).not.toHaveBeenCalled()
})

const assignment = `data: ${JSON.stringify({
  kind: "submission",
  submission: { id: "s1", pageUrl: "u", pageTitle: "t", sentAt: "now", marks: [] },
})}\n\n`

it("refreshes preferences for every snapshot and notification, without reconnecting for a notification", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "https://desk.example")
  const frame = `data: ${JSON.stringify(snapshot)}\n\n`
  const changed = 'data: {"kind":"preferences"}\n\n'
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(streamOf([frame, changed, changed, assignment], { open: true })))
    .mockResolvedValueOnce(new Response(streamOf([frame], { open: true })))
  const controller = new AbortController()
  const onPreferences = vi.fn()
  const onChoices = vi.fn().mockImplementationOnce(() => undefined).mockImplementationOnce(() => { controller.abort() })
  const onError = vi.fn(() => { controller.abort() })
  await watchDeskChoices(keyConnection(storage), { onPreferences, onChoices, onError }, controller.signal, fetchImpl)
  expect(onPreferences).toHaveBeenCalledTimes(4)
  expect(onChoices).toHaveBeenCalledTimes(2)
  expect(fetchImpl).toHaveBeenCalledTimes(2)
  expect(onError).not.toHaveBeenCalled()
})

it("ignores an earlier non-snapshot event and accepts CRLF frames", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100")
  const other = JSON.stringify({ kind: "submission", submission: { id: "s1", pageUrl: "u", pageTitle: "t", sentAt: "now", marks: [] } })
  const body = `data: ${other}\r\n\r\ndata: ${JSON.stringify(snapshot)}\r\n\r\n`
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(streamOf([body])))
  const controller = new AbortController()
  const choices = vi.fn(() => {
    controller.abort()
  })
  const onError = vi.fn()
  await watchDeskChoices(keyConnection(storage), { onChoices: choices, onError }, controller.signal, fetchImpl)
  expect(choices).toHaveBeenCalledExactlyOnceWith({
    sessions: ["s-coord", "s-w27"],
    issues: ["SHOP-101", "kosár árfelirat javítása"],
  })
  expect(onError).not.toHaveBeenCalled()
})

it("reports an absent or unreadable Desk address without sending a request", async () => {
  const { signal } = new AbortController()
  const onChoices = vi.fn()
  const onError = vi.fn()
  const noFetch = vi.fn<typeof fetch>()
  for (const storage of [fakeStorage(), { get: () => Promise.reject(new Error("Cannot read setting")) }]) {
    await watchDeskChoices(keyConnection(storage), { onChoices, onError }, signal, noFetch)
  }
  expect(onError.mock.calls).toEqual([
    [{ _tag: "MissingDeskAddress" }], [{ _tag: "UnreadableSettings" }],
  ])
  expect(onChoices).not.toHaveBeenCalled()
  expect(noFetch).not.toHaveBeenCalled()
})

it("reports failed connections, unreadable bodies and ended streams before delivering recovered choices", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100")
  const controller = new AbortController()
  const frame = `data: ${JSON.stringify(snapshot)}\n\n`
  const fetchImpl = vi.fn<typeof fetch>()
    .mockImplementation(() => {
      controller.abort()
      return Promise.reject(new Error("Unexpected reconnect"))
    })
    .mockRejectedValueOnce(new TypeError("fetch failed"))
    .mockResolvedValueOnce(new Response("no", { status: 503 }))
    .mockResolvedValueOnce(new Response(streamOf(["data: {broken}\n\n"])))
    .mockResolvedValueOnce(new Response(streamOf([])))
    .mockResolvedValueOnce(new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("Event stream body failed"))
      },
    })))
    .mockResolvedValueOnce(new Response(streamOf([frame])))
    .mockResolvedValueOnce(new Response(streamOf([frame], { open: true })))
  const events: ("snapshot" | DeskFailure)[] = []
  vi.useFakeTimers()
  const watching = watchDeskChoices(keyConnection(storage), {
    onChoices() {
      events.push("snapshot")
      if (events.length === 8) controller.abort()
    },
    onError(failure) {
      events.push(failure)
    },
  }, controller.signal, fetchImpl)
  try {
    if (config.reconnectMs === 0) {
      await vi.runAllTimersAsync()
    } else {
      for (let attempt = 1; attempt <= 6; attempt++) {
        await vi.advanceTimersByTimeAsync(config.reconnectMs - 1)
        expect(fetchImpl).toHaveBeenCalledTimes(attempt)
        await vi.advanceTimersByTimeAsync(1)
      }
    }
    expect(fetchImpl).toHaveBeenCalledTimes(7)
    await watching
  } finally {
    controller.abort()
    vi.useRealTimers()
  }
  expect(events).toStrictEqual([
    { _tag: "StreamUnavailable" },
    { _tag: "StreamFailed", status: 503 },
    { _tag: "InvalidResponse" },
    { _tag: "MissingSnapshot" },
    { _tag: "StreamInterrupted" },
    "snapshot",
    { _tag: "StreamInterrupted" },
    "snapshot",
  ])
  expect(fetchImpl).toHaveBeenCalledTimes(7)
})

it("stops a pending reconnect when the panel closes", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100")
  const controller = new AbortController()
  const onError = vi.fn(() => {
    queueMicrotask(() => { controller.abort() })
  })
  const onChoices = vi.fn()
  const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed"))
  await watchDeskChoices(keyConnection(storage), { onChoices, onError }, controller.signal, fetchImpl)
  expect(onError).toHaveBeenCalledExactlyOnceWith({ _tag: "StreamUnavailable" })
  expect(fetchImpl).toHaveBeenCalledTimes(1)
  expect(onChoices).not.toHaveBeenCalled()
})

it("reports revoked credentials without reconnecting", async () => {
  const storage = fakeStorage()
  const origin = "https://desk.invalid"
  await saveServerAddress(storage, origin)
  await storage.set({ [config.apiKeyPrefix + origin]: "revoked" })
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 401 }))
  const onError = vi.fn()
  await watchDeskChoices(keyConnection(storage), { onChoices: vi.fn(), onError }, new AbortController().signal, fetchImpl)
  expect(fetchImpl).toHaveBeenCalledTimes(1)
  expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({ credentials: "omit", headers: { "x-api-key": "revoked" } })
  expect(onError).toHaveBeenCalledExactlyOnceWith({ _tag: "Unauthorized" })
})
