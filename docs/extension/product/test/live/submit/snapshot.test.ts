import { expect, it, vi } from "@effect/vitest"
import { saveServerAddress } from "../../../lib/config/server-address.ts"
import { readDeskChoices } from "../../../lib/live/submit/snapshot.ts"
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

it("reads the sessions and issues from the first snapshot frame even across chunks", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100/path")
  const frame = `data: ${JSON.stringify(snapshot)}\n\n`
  const cancelled = vi.fn()
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(streamOf([frame.slice(0, 17), frame.slice(17)], { open: true, onCancel: cancelled }), {
      headers: { "content-type": "text/event-stream" },
    }),
  )
  expect(await readDeskChoices(storage, fetchImpl)).toStrictEqual({
    sessions: ["s-coord", "s-w27"],
    issues: ["SHOP-101", "kosár árfelirat javítása"],
  })
  expect(fetchImpl.mock.calls[0]?.[0]).toBe("http://127.0.0.1:4100/api/events")
  expect(fetchImpl.mock.calls[0]?.[1]?.headers).toStrictEqual({ accept: "text/event-stream" })
  expect(cancelled).toHaveBeenCalled()
})

it("ignores an earlier non-snapshot event and accepts CRLF frames", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100")
  const other = JSON.stringify({ kind: "submission", submission: { id: "s1", pageUrl: "u", pageTitle: "t", sentAt: "now", marks: [] } })
  const body = `data: ${other}\r\n\r\ndata: ${JSON.stringify(snapshot)}\r\n\r\n`
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(streamOf([body])))
  expect(await readDeskChoices(storage, fetchImpl)).toStrictEqual({
    sessions: ["s-coord", "s-w27"],
    issues: ["SHOP-101", "kosár árfelirat javítása"],
  })
})

it("rejects a missing address, a failed response, an unreadable frame and a stream without a snapshot", async () => {
  await expect(readDeskChoices(fakeStorage(), vi.fn<typeof fetch>())).rejects.toThrow("A Desk szerver címe nincs beállítva.")
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100")
  await expect(readDeskChoices(storage, vi.fn<typeof fetch>().mockResolvedValue(new Response("no", { status: 503 }))))
    .rejects.toThrow("HTTP 503")
  await expect(readDeskChoices(storage, vi.fn<typeof fetch>().mockResolvedValue(
    new Response(streamOf(["data: {broken}\n\n"])),
  ))).rejects.toThrow()
  await expect(readDeskChoices(storage, vi.fn<typeof fetch>().mockResolvedValue(
    new Response(streamOf([])),
  ))).rejects.toThrow("snapshot nélkül")
})
