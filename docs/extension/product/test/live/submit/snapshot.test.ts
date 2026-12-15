import { expect, it, vi } from "@effect/vitest"
import { saveServerAddress } from "../../../lib/config/server-address.ts"
import { watchDeskChoices } from "../../../lib/live/submit/snapshot.ts"
import { fakeStorage } from "../../capture/fake-storage.ts"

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
  await expect(watchDeskChoices(storage, choices, controller.signal, fetchImpl)).rejects.toMatchObject({ name: "AbortError" })
  expect(choices).toHaveBeenNthCalledWith(1, {
    sessions: ["s-coord", "s-w27"],
    issues: ["SHOP-101", "kosár árfelirat javítása"],
  })
  expect(choices).toHaveBeenNthCalledWith(2, {
    sessions: ["s-new"],
    issues: ["SHOP-101", "kosár árfelirat javítása"],
  })
  expect(fetchImpl.mock.calls[0]?.[0]).toBe("http://127.0.0.1:4100/api/events")
  expect(fetchImpl.mock.calls[0]?.[1]?.headers).toStrictEqual({ accept: "text/event-stream" })
  expect(fetchImpl.mock.calls[0]?.[1]?.redirect).toBe("error")
  expect(fetchImpl).toHaveBeenCalledTimes(2)
  expect(cancelled).toHaveBeenCalledTimes(2)
})

const assignment = `data: ${JSON.stringify({
  kind: "submission",
  submission: { id: "s1", pageUrl: "u", pageTitle: "t", sentAt: "now", marks: [] },
})}\n\n`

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
  await expect(watchDeskChoices(storage, choices, controller.signal, fetchImpl)).rejects.toMatchObject({ name: "AbortError" })
  expect(choices).toHaveBeenCalledExactlyOnceWith({
    sessions: ["s-coord", "s-w27"],
    issues: ["SHOP-101", "kosár árfelirat javítása"],
  })
})

it("rejects a missing address, a failed response, an unreadable frame and a stream without a snapshot", async () => {
  const { signal } = new AbortController()
  const choices = vi.fn()
  const noFetch = vi.fn<typeof fetch>()
  for (const storage of [fakeStorage(), { get: () => Promise.reject(new Error("Cannot read setting")) }]) {
    await expect(watchDeskChoices(storage, choices, signal, noFetch))
      .rejects.toThrow("A Desk szerver címe nem érhető el.")
  }
  expect(noFetch).not.toHaveBeenCalled()
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100")
  await expect(watchDeskChoices(storage, choices, signal, vi.fn<typeof fetch>().mockResolvedValue(new Response("no", { status: 503 }))))
    .rejects.toThrow("HTTP 503")
  await expect(watchDeskChoices(storage, choices, signal, vi.fn<typeof fetch>().mockResolvedValue(
    new Response(streamOf(["data: {broken}\n\n"])),
  ))).rejects.toThrow()
  await expect(watchDeskChoices(storage, choices, signal, vi.fn<typeof fetch>().mockResolvedValue(
    new Response(streamOf([])),
  ))).rejects.toThrow("snapshot nélkül")
  expect(choices).not.toHaveBeenCalled()
})
