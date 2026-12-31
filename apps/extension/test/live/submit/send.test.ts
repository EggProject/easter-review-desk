import { keyConnection } from "@/config/key.ts"
import { config } from "@/config/settings.ts"
import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { mediaPrefix } from "@easter-review-desk/http-contract/media/group"
import { expect, it, vi } from "@effect/vitest"
import type { SubmitRequest } from "@easter-review-desk/http-contract/submissions/requests"
import { saveServerAddress } from "@easter-review-desk/extension-sign-in/address-storage"
import { submitToDesk } from "@easter-review-desk/tab-drafts/send"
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
  const outcome = await submitToDesk(keyConnection(storage), request, fetchImpl)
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
  const submitted = submitToDesk(keyConnection(storage), request, fetchImpl, () => current)
  const slot = await keyRead.promise
  expect(slot).toBe(config.apiKeyPrefix + address)
  current = false
  delayedKey.resolve({ [slot]: "replacement" })
  expect(await submitted).toEqual({
    ok: false, failure: { _tag: "ConnectionChanged" },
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
  expect(await submitToDesk(keyConnection(storage), request, fetchImpl, () => current)).toEqual({
    ok: true, submission: saved, submissionsUrl: "https://first.example:8443/?screen=submissions",
  })
})

it("returns only the contract tag and reason for each submission refusal", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100")
  const missing = await submitToDesk(keyConnection(storage), request, vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      _tag: "SubmissionInputRefused",
      reason: "missing-or-invalid-screenshot",
      message: "Hiányzó jelöléskép",
    }, { status: 400 }),
  ))
  expect(missing).toStrictEqual({
    ok: false, failure: { _tag: "SubmissionInputRefused", reason: "missing-or-invalid-screenshot" },
  })

  const emptyTarget = await submitToDesk(keyConnection(storage), request, vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      _tag: "SubmissionInputRefused",
      reason: "empty-assignment-target",
      message: "Assignment targets must be non-empty.",
    }, { status: 400 }),
  ))
  expect(emptyTarget).toStrictEqual({
    ok: false, failure: { _tag: "SubmissionInputRefused", reason: "empty-assignment-target" },
  })
})

it("retains only the HTTP status when the server does not return a valid refusal", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "https://desk.example")
  for (const body of [
    { _tag: "SubmissionInputRefused", reason: "unknown", message: "Untrusted reason" },
    { _tag: "SubmissionInputRefused", reason: "empty-assignment-target", message: 123 },
    { message: "Untrusted message", detail: "Untrusted detail" },
  ]) {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(body, { status: 400 }))
    expect(await submitToDesk(keyConnection(storage), request, fetchImpl)).toStrictEqual({
      ok: false, failure: { _tag: "RequestFailed", status: 400 },
    })
  }
})

it("reports a missing address, a network failure and malformed success", async () => {
  const fetchImpl = vi.fn<typeof fetch>()
  expect(await submitToDesk(keyConnection(fakeStorage()), request, fetchImpl)).toStrictEqual({
    ok: false,
    failure: { _tag: "MissingDeskAddress" },
  })
  expect(await submitToDesk(keyConnection({ get: () => Promise.reject(new Error("Cannot read setting")) }), request, fetchImpl))
    .toStrictEqual({ ok: false, failure: { _tag: "UnreadableSettings" } })
  expect(fetchImpl).not.toHaveBeenCalled()

  const storage = fakeStorage()
  await saveServerAddress(storage, "http://127.0.0.1:4100")
  expect(await submitToDesk(keyConnection(storage), request, vi.fn<typeof fetch>().mockRejectedValue(new Error("offline")))).toStrictEqual({
    ok: false,
    failure: { _tag: "ServerUnavailable" },
  })
  expect(await submitToDesk(keyConnection(storage), request, vi.fn<typeof fetch>().mockResolvedValue(
    new Response("Internal server error", { status: 500 }),
  ))).toStrictEqual({ ok: false, failure: { _tag: "RequestFailed", status: 500 } })
  expect(await submitToDesk(keyConnection(storage), request, vi.fn<typeof fetch>().mockResolvedValue(
    new Response("", { status: 500 }),
  ))).toStrictEqual({ ok: false, failure: { _tag: "SubmissionFailed", status: 500 } })
  expect(await submitToDesk(keyConnection(storage), request, vi.fn<typeof fetch>().mockResolvedValue(
    new Response("{not json", { status: 200 }),
  ))).toStrictEqual({ ok: false, failure: { _tag: "InvalidResponse" } })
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
  expect(await submitToDesk(keyConnection(storage), request, fetchImpl))
    .toStrictEqual({ ok: false, failure: { _tag: "UnreadableResponse" } })
})

it("only sends the stored key to its own Desk origin", async () => {
  const storage = fakeStorage()
  const origin = "https://desk.invalid"
  await storage.set({ [config.apiKeyPrefix + origin]: "stored" })
  for (const address of [origin, "https://other.invalid"]) {
    await saveServerAddress(storage, address)
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(Response.json(saved))
    await submitToDesk(keyConnection(storage), request, fetchImpl)
    const init = fetchImpl.mock.calls[0]?.[1]
    expect(init?.credentials).toBe("omit")
    expect(new Headers(init?.headers).get("x-api-key")).toBe(address === origin ? "stored" : null)
  }
})
