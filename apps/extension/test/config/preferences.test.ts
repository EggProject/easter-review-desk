import { expect, it, vi } from "@effect/vitest"
import { readPreferences } from "@/config/preferences.ts"
import { saveDeskSettings, saveServerAddress } from "@/config/server-address.ts"
import { fakeStorage } from "../support/fake-storage.ts"

it("sends a read-only request to the configured origin using only its key", async () => {
  const storage = fakeStorage()
  const preferences = { theme: "klasszikus", mode: "light", language: "hu" }
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(preferences))
  await saveDeskSettings(storage, "https://other.example", "other")
  await saveDeskSettings(storage, "https://desk.example/desk", "current")
  expect(await readPreferences(storage, fetchImpl)).toEqual(preferences)
  expect(fetchImpl).toHaveBeenCalledExactlyOnceWith("https://desk.example/api/preferences", {
    method: "GET", credentials: "omit", redirect: "error", headers: { "x-api-key": "current" },
  })
})

it("sends nothing for missing, invalid or unreadable settings or a missing key", async () => {
  const fetchImpl = vi.fn<typeof fetch>()
  const storage = fakeStorage()
  expect(await readPreferences(storage, fetchImpl)).toBeUndefined()
  for (const address of ["", "ftp://invalid", "https://desk.example"]) {
    await saveServerAddress(storage, address)
    expect(await readPreferences(storage, fetchImpl)).toBeUndefined()
  }
  expect(await readPreferences({ get: () => Promise.reject(new Error("storage unavailable")) }, fetchImpl)).toBeUndefined()
  expect(fetchImpl).not.toHaveBeenCalled()
})

it("distinguishes a valid unset response from rejected, unavailable or malformed responses", async () => {
  const storage = fakeStorage()
  await saveDeskSettings(storage, "https://desk.example", "key")
  const unset = { theme: null, mode: null, language: null }
  const fetchImpl = vi.fn<typeof fetch>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json(unset, { status: 401 }))
    .mockResolvedValueOnce(Response.json(unset, { status: 500 }))
    .mockResolvedValueOnce(new Response("{"))
    .mockResolvedValueOnce(Response.json({ theme: "klasszikus" }))
    .mockResolvedValueOnce(Response.json({ ...unset, extra: true }))
    .mockResolvedValueOnce(Response.json({ ...unset, mode: "auto" }))
    .mockResolvedValueOnce(Response.json({ theme: null, mode: null }))
    .mockResolvedValueOnce(Response.json({ ...unset, language: "de" }))
    .mockResolvedValueOnce(Response.json(unset))
  for (let index = 0; index < 9; index++) expect(await readPreferences(storage, fetchImpl)).toBeUndefined()
  expect(await readPreferences(storage, fetchImpl)).toEqual(unset)
})
