import { login } from "../../../../scripts/browser/accounts.mts"
import { deskFetch } from "@easter-review-desk/browser-harness/browser/login"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { suite } from "./config.ts"
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Schema } from "effect"
import { startService, type StartedService } from "@easter-review-desk/browser-harness/browser-harness"

const decodeLine = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))

export interface DeskService {
  readonly url: string
  readonly store: string
  stop(): Promise<void>
}

// The isolated Desk and the Chrome profile are independent until configureDesk.
export async function joinDeskAndChrome<D extends { stop(): Promise<void> }, C extends { close(): Promise<void> }>(
  desk: Promise<D>,
  chrome: Promise<C>,
) {
  const [service, browser] = await Promise.allSettled([desk, chrome])
  if (service.status === "fulfilled" && browser.status === "fulfilled") {
    return { service: service.value, loaded: browser.value }
  }
  const cleanup = await Promise.allSettled([
    service.status === "fulfilled" && service.value.stop(),
    browser.status === "fulfilled" && browser.value.close(),
  ])
  const errors = [service, browser, ...cleanup].flatMap((result): unknown[] =>
    result.status === "rejected" ? [result.reason] : [])
  throw new AggregateError(errors, "Desk or Chrome startup failed", { cause: errors[0] })
}

export async function startDeskService(): Promise<DeskService> {
  const parent = await mkdtemp(join(tmpdir(), "live-submit-store-"))
  let service: StartedService | undefined
  const stop = async () => {
    try {
      await service?.stop()
    } finally {
      await rm(parent, { recursive: true, force: true })
    }
  }
  try {
    const previous = process.env.TMPDIR
    process.env.TMPDIR = parent
    let starting: Promise<StartedService>
    try {
      starting = startService("apps/server/test/submissions/browser.ts")
    } finally {
      if (previous === undefined) delete process.env.TMPDIR
      else process.env.TMPDIR = previous
    }
    service = await starting
    const { url } = decodeLine(service.line)
    const stores = await readdir(parent, { withFileTypes: true })
    const [store] = stores.filter((entry) => entry.isDirectory() && entry.name.startsWith("review-desk-"))
    if (store === undefined) throw new Error("Missing isolated submission store")
    return { url, store: join(parent, store.name), stop }
  } catch (error) {
    await stop()
    throw error
  }
}

export async function startProductionDesk() {
  const parent = await mkdtemp(join(tmpdir(), "live-submit-"))
  const store = join(parent, "store")
  let release: (() => boolean) | undefined
  let service: StartedService | undefined
  const stop = async () => {
    try {
      release?.()
      await service?.stop()
    } finally {
      await rm(parent, { recursive: true, force: true })
    }
  }
  try {
    service = await startService("apps/server/test/runtime/test-entry.ts", [
      "apps/server/test/runtime/browser-submit.ts", store, "--port", String(suite.servicePort),
    ])
    const { url } = decodeLine(service.line)
    release = await login(store, url)
    const body = new FormData()
    body.set("meta", JSON.stringify({
      kind: "text", sessionId: "s-w27", title: "Cart", question: "Price?", issueKey: "kosár árfelirat javítása",
      page: "Cart", tags: [], before: { label: "Before", text: "Old" }, after: { label: "After", text: "New" },
    }))
    const saved = await deskFetch(`${url}${reviewsRoutes.upload}/`, { method: "POST", headers: { "x-review-desk": "1" }, body })
    if (!saved.ok) throw new Error(await saved.text())
    const sample: unknown = JSON.parse(await readFile(join(parent, "sample.json"), "utf8"))
    const origins = async () => (await readFile(join(parent, "origins"), "utf8")).trimEnd().split("\n")
    return { url, store, stop, sample, origins }
  } catch (error) {
    await stop()
    throw error
  }
}
