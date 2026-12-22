import { config } from "@/config/settings.ts"
import { submissionsRoutes } from "@easter-review-desk/contract/http/submissions/group"
import { mediaPrefix } from "@easter-review-desk/contract/http/media/group"
import { expect, it, vi } from "@effect/vitest"
import type { SubmitRequest } from "@easter-review-desk/contract/http/submissions/requests"
import { saveServerAddress } from "@/config/server-address.ts"
import { submitToDesk } from "@/live/submit/send.ts"
import { fakeStorage } from "../../support/fake-storage.ts"

const png = "data:image/png;base64,iVBORw0KGgo="

const request: typeof SubmitRequest.Type = {
  pageUrl: "https://zoldsegbolt.example/kosar",
  pageTitle: "Kosár | Zöldség Bolt",
  marks: [{ picture: { src: png, width: 12, height: 8, x: 0, y: 0, w: 1, h: 1 }, note: "a számláló lelóg a fejlécről" }],
}

const saved = {
  ...request,
  id: "submission-1",
  sentAt: "2026-12-15T10:00:00.000Z",
  marks: [{ picture: { src: `${mediaPrefix}submission-1/1.png`, width: 12, height: 8, x: 0, y: 0, w: 1, h: 1 }, note: "a számláló lelóg a fejlécről" }],
}

it("posts the exact JSON body to the saved origin and decodes the stored submission", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100/other/path")
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(saved))
  const outcome = await submitToDesk(storage, request, fetchImpl)
  expect(outcome).toStrictEqual({
    ok: true, submission: saved, submissionsUrl: "http://127.0.0.1:4100/?screen=submissions",
  })
  expect(fetchImpl.mock.calls).toHaveLength(1)
  const [url, init] = fetchImpl.mock.calls[0] ?? []
  expect(url).toBe(`http://127.0.0.1:4100${submissionsRoutes.submit}/`)
  expect(url).toBe("http://127.0.0.1:4100/api/submissions/")
  expect(init?.method).toBe("POST")
  expect(init?.redirect).toBe("error")
  expect(init?.headers).toStrictEqual({ "content-type": "application/json" })
  expect(init?.body).toBe(JSON.stringify(request))
})

it("does not post if the connection changes while its API key is being read", async () => {
  const address = "https://first.example"
  const keyRead = Promise.withResolvers<string>()
  const delayedKey = Promise.withResolvers<Record<string, unknown>>()
  const storage = {
    get(name: string) {
      if (name === config.addressKey) return Promise.resolve({ [name]: address })
      keyRead.resolve(name)
      return delayedKey.promise
    },
  }
  const fetchImpl = vi.fn<typeof fetch>()
  let current = true
  const submitted = submitToDesk(storage, request, fetchImpl, () => current)
  const slot = await keyRead.promise
  expect(slot).toBe(config.apiKeyPrefix + address)
  current = false
  delayedKey.resolve({ [slot]: "replacement" })
  expect(await submitted).toEqual({
    ok: false, message: "Megváltozott a Desk kapcsolata. Ellenőrizd a címzettet, majd küldd be újra.",
  })
  expect(fetchImpl).not.toHaveBeenCalled()
})

it("links to the origin that received the submission even if the address changes in flight", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "https://first.example:8443/path?view=review#mark")
  let current = true
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => {
    current = false
    await saveServerAddress(storage, "https://next.example")
    return Response.json(saved)
  })
  expect(await submitToDesk(storage, request, fetchImpl, () => current)).toEqual({
    ok: true, submission: saved, submissionsUrl: "https://first.example:8443/?screen=submissions",
  })
})

it("passes refusal messages through", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100")
  const missing = await submitToDesk(storage, request, vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      _tag: "SubmissionInputRefused",
      reason: "missing-or-invalid-screenshot",
      message: "Hiányzó jelöléskép",
    }, { status: 400 }),
  ))
  expect(missing).toStrictEqual({ ok: false, message: "Hiányzó jelöléskép" })

  const emptyTarget = await submitToDesk(storage, request, vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      _tag: "SubmissionInputRefused",
      reason: "empty-assignment-target",
      message: "Assignment targets must be non-empty.",
    }, { status: 400 }),
  ))
  expect(emptyTarget).toStrictEqual({ ok: false, message: "Assignment targets must be non-empty." })
})

it("reports a missing address, a network failure and malformed success", async () => {
  const fetchImpl = vi.fn<typeof fetch>()
  expect(await submitToDesk(fakeStorage(), request, fetchImpl)).toStrictEqual({
    ok: false,
    message: "Még nincs beállítva a Desk szerver címe",
  })
  expect(await submitToDesk({ get: () => Promise.reject(new Error("Cannot read setting")) }, request, fetchImpl))
    .toStrictEqual({ ok: false, message: "Nem sikerült beolvasni a beállításokat." })
  expect(fetchImpl).not.toHaveBeenCalled()

  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100")
  expect(await submitToDesk(storage, request, vi.fn<typeof fetch>().mockRejectedValue(new Error("offline")))).toStrictEqual({
    ok: false,
    message: "A szerver nem érhető el.",
  })
  expect(await submitToDesk(storage, request, vi.fn<typeof fetch>().mockResolvedValue(
    new Response("Internal server error", { status: 500 }),
  ))).toStrictEqual({ ok: false, message: "Internal server error" })
  expect(await submitToDesk(storage, request, vi.fn<typeof fetch>().mockResolvedValue(
    new Response("", { status: 500 }),
  ))).toStrictEqual({ ok: false, message: "A beküldés nem mentődött (HTTP 500)." })
  expect(await submitToDesk(storage, request, vi.fn<typeof fetch>().mockResolvedValue(
    new Response("{not json", { status: 200 }),
  ))).toStrictEqual({ ok: false, message: "A szerver válasza hibás." })
})

it("reports an unreadable response when reading the body fails", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100")
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.error(new Error("Response body failed"))
    },
  })
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(body))
  expect(await submitToDesk(storage, request, fetchImpl))
    .toStrictEqual({ ok: false, message: "A szerver válasza nem olvasható." })
})

it("only sends the stored key to its own Desk origin", async () => {
  const storage = fakeStorage()
  const origin = "https://desk.invalid"
  await storage.set({ [config.apiKeyPrefix + origin]: "stored" })
  for (const address of [origin, "https://other.invalid"]) {
    await saveServerAddress(storage, address)
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(saved))
    await submitToDesk(storage, request, fetchImpl)
    const init = fetchImpl.mock.calls[0]?.[1]
    expect(init?.credentials).toBe("omit")
    expect(new Headers(init?.headers).get("x-api-key")).toBe(address === origin ? "stored" : null)
  }
})
