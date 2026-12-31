import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { subscribeDesk, subscribeReconnectSnapshots } from "@easter-review-desk/review-state/lib/remote/desk-events"

/**
 * The parts of one browser that the tabs share: the server streams, the channel, the lock and the page
 * events. Nothing is delivered until the test settles, one message at a time, so every order is chosen.
 */
function fakeBrowser({ locks = true } = {}) {
  const tasks: (() => void)[] = []
  const sources: FakeEventSource[] = []
  const channels = new Set<FakeChannel>()
  const waiting: (() => void)[] = []
  const pages: { hide: EventListener; show: EventListener | undefined }[] = []
  let locked = false

  class FakeEventSource {
    static readonly CLOSED = 2
    readyState = 0
    onmessage: ((event: { data: string }) => void) | null = null
    onerror: (() => void) | null = null
    constructor() {
      sources.push(this)
    }
    close() {
      this.readyState = FakeEventSource.CLOSED
    }
    emit(data: string) {
      if (this.readyState !== FakeEventSource.CLOSED) tasks.push(() => { this.onmessage?.({ data }) })
    }
    drop() {
      this.readyState = 0
      this.onerror?.()
    }
    refuse() {
      this.close()
      this.onerror?.()
    }
  }

  class FakeChannel {
    onmessage: ((event: { data: unknown }) => void) | null = null
    constructor() {
      channels.add(this)
    }
    postMessage(message: unknown) {
      send(message, this)
    }
    close() {
      channels.delete(this)
    }
  }

  function send(message: unknown, sender?: FakeChannel) {
    for (const channel of channels) {
      if (channel === sender) continue
      const data: unknown = structuredClone(message)
      tasks.push(() => { if (channels.has(channel)) channel.onmessage?.({ data }) })
    }
  }

  function grant() {
    if (!locked) waiting.shift()?.()
  }

  const lockManager = {
    request(_name: string, { signal }: { signal: AbortSignal }, hold: () => Promise<undefined> | undefined) {
      return new Promise<void>((resolve, reject) => {
        const run = () => {
          signal.removeEventListener("abort", abandon)
          locked = true
          void Promise.resolve(hold()).then(() => {
            locked = false
            resolve()
            tasks.push(grant)
          })
        }
        const abandon = () => {
          const place = waiting.indexOf(run)
          if (place < 0) return
          waiting.splice(place, 1)
          reject(new DOMException("Abandoned", "AbortError"))
        }
        signal.addEventListener("abort", abandon)
        waiting.push(run)
        tasks.push(grant)
      })
    },
  }

  const page = new EventTarget()
  const listen = page.addEventListener.bind(page)
  page.addEventListener = (type: string, listener: EventListener) => {
    if (type === "pagehide") pages.push({ hide: listener, show: undefined })
    const latest = pages.at(-1)
    if (type === "pageshow" && latest) latest.show = listener
    // Page transitions belong to one tab, the connection events to all of them.
    if (type !== "pagehide" && type !== "pageshow") listen(type, listener)
  }
  const navigator = { onLine: true, ...(locks && { locks: lockManager }) }
  vi.stubGlobal("window", page)
  vi.stubGlobal("navigator", navigator)
  vi.stubGlobal("EventSource", FakeEventSource)
  vi.stubGlobal("BroadcastChannel", FakeChannel)

  async function settle() {
    for (;;) {
      // Lets the lock's promises run before the next message.
      for (let turn = 0; turn < 5; turn += 1) await Promise.resolve()
      const task = tasks.shift()
      if (!task) return
      task()
    }
  }

  function transition(tab: number, type: "hide" | "show") {
    const event = Object.assign(new Event(`page${type}`), { persisted: true })
    pages[tab]?.[type]?.(event)
  }

  return {
    settle,
    sources: () => sources.length,
    openSources: () => sources.flatMap((source, index) => source.readyState === FakeEventSource.CLOSED ? [] : [index]),
    source(index: number) {
      const source = sources[index]
      if (!source) throw new Error(`No event stream ${String(index)}`)
      return source
    },
    async setOnline(online: boolean) {
      navigator.onLine = online
      page.dispatchEvent(new Event(online ? "online" : "offline"))
      await settle()
    },
    hide: (tab: number) => { transition(tab, "hide") },
    show: (tab: number) => { transition(tab, "show") },
    post: (message: unknown) => { send(message) },
  }
}

const unsubscribe: (() => void)[] = []
let browser: ReturnType<typeof fakeBrowser>

beforeEach(() => {
  browser = fakeBrowser()
})

afterEach(async () => {
  unsubscribe.splice(0).forEach((leave) => { leave() })
  await browser.settle()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function snapshot(name: string): string {
  return JSON.stringify({ kind: "snapshot", state: {
    reviews: [], decisions: [], submissions: [], sessions: [], issues: [{ key: name, title: name }],
  } })
}

function change(name: string): string {
  return JSON.stringify({ kind: "comment", reviewId: "review", comment: { id: name, author: "agent", text: name, at: "now" } })
}

async function openTab() {
  const seen: string[] = []
  const leave = subscribeDesk((event, reconnected) => {
    if (event.kind === "snapshot") seen.push(`${event.state.issues[0]?.key ?? ""}${reconnected ? " reconnected" : ""}`)
    else if (event.kind === "comment") seen.push(event.comment.id)
  })
  unsubscribe.push(leave)
  await browser.settle()
  return { seen, leave }
}

async function emit(source: number, data: string) {
  browser.source(source).emit(data)
  await browser.settle()
}

/** Two tabs that follow one stream: the second join opened stream 1 and replaced stream 0. */
async function twoTabs() {
  const first = await openTab()
  await emit(0, snapshot("one"))
  const second = await openTab()
  await emit(1, snapshot("two"))
  return { first, second }
}

describe("one shared event stream", () => {
  it("keeps one stream and hands a joining tab a new snapshot before what follows it", async () => {
    const first = await openTab()
    await emit(0, snapshot("one"))
    await emit(0, change("before"))
    const second = await openTab()
    await emit(0, change("while-opening"))
    expect(second.seen).toEqual([])
    await emit(1, snapshot("two"))
    await emit(1, change("after"))
    await emit(0, change("stale"))

    expect(first.seen).toEqual(["one", "before", "while-opening", "two", "after"])
    expect(second.seen).toEqual(["two", "after"])
    expect(browser.openSources()).toEqual([1])
  })

  it("answers a join that arrives while a stream is opening with a later one", async () => {
    await openTab()
    await emit(0, snapshot("one"))
    const second = await openTab()
    const third = await openTab()
    await emit(1, snapshot("two"))
    expect(third.seen).toEqual([])
    await emit(2, snapshot("three"))

    expect(second.seen).toEqual(["two", "three"])
    expect(third.seen).toEqual(["three"])
    expect(browser.openSources()).toEqual([2])
  })

  it("gives the stream to the next tab when the leader goes, without calling it a reconnect", async () => {
    const { first, second } = await twoTabs()
    const third = await openTab()
    await emit(2, snapshot("three"))
    first.leave()
    await browser.settle()
    await emit(3, snapshot("four"))
    await emit(3, change("after"))

    expect(second.seen).toEqual(["two", "three", "four", "after"])
    expect(third.seen).toEqual(["three", "four", "after"])
    expect(browser.openSources()).toEqual([3])
  })

  it("answers a join that the old leader left open", async () => {
    const first = await openTab()
    await emit(0, snapshot("one"))
    const second = await openTab()
    first.leave()
    await browser.settle()
    await emit(2, snapshot("two"))

    expect(second.seen).toEqual(["two"])
    expect(browser.openSources()).toEqual([2])
  })

  it("reports a lost connection in every tab that was connected", async () => {
    const { first, second } = await twoTabs()
    const listener = vi.fn()
    unsubscribe.push(subscribeReconnectSnapshots(listener))
    browser.source(1).drop()
    await emit(1, snapshot("again"))

    expect(first.seen.at(-1)).toBe("again reconnected")
    expect(second.seen.at(-1)).toBe("again reconnected")
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it("reports the loss when a joining tab's stream replaces the lost one, but not to that tab", async () => {
    const { first } = await twoTabs()
    browser.source(1).drop()
    const third = await openTab()
    await emit(2, snapshot("three"))

    expect(first.seen.at(-1)).toBe("three reconnected")
    expect(third.seen).toEqual(["three"])
  })

  it("reports a loss that the leader saw before it went", async () => {
    const { first, second } = await twoTabs()
    browser.source(1).drop()
    await browser.settle()
    first.leave()
    await browser.settle()
    await emit(2, snapshot("three"))

    expect(second.seen).toEqual(["two", "three reconnected"])
  })

  it("reports a loss that the leader saw when its message arrives after the lock", async () => {
    const { first, second } = await twoTabs()
    first.leave()
    await browser.settle()
    browser.post({ kind: "lost" })
    await emit(2, snapshot("three"))

    expect(second.seen).toEqual(["two", "three reconnected"])
  })

  it("reports the loss when the next leader cannot reach the server at first", async () => {
    const { first, second } = await twoTabs()
    first.leave()
    await browser.settle()
    browser.source(2).drop()
    await emit(2, snapshot("three"))

    expect(second.seen).toEqual(["two", "three reconnected"])
  })

  it("reports the loss when the next leader was refused until a new sign-in", async () => {
    const { first, second } = await twoTabs()
    first.leave()
    await browser.settle()
    browser.source(2).refuse()
    const signedIn = await openTab()
    await emit(3, snapshot("three"))

    expect(second.seen).toEqual(["two", "three reconnected"])
    expect(signedIn.seen).toEqual(["three"])
  })

  it("reports no loss when only the stream opened for a joining tab fails at first", async () => {
    const { first, second } = await twoTabs()
    await openTab()
    browser.source(2).drop()
    await emit(2, snapshot("three"))

    expect(first.seen.at(-1)).toBe("three")
    expect(second.seen.at(-1)).toBe("three")
  })

  it("closes the stream while offline and reports the loss once online again", async () => {
    const { first, second } = await twoTabs()
    await browser.setOnline(false)
    expect(browser.openSources()).toEqual([])
    await browser.setOnline(true)
    await emit(2, snapshot("online"))

    expect(first.seen.at(-1)).toBe("online reconnected")
    expect(second.seen.at(-1)).toBe("online reconnected")
    expect(browser.openSources()).toEqual([2])
  })

  it("gives a tab of a new sign-in only the stream opened for it", async () => {
    const remaining = await openTab()
    await emit(0, snapshot("earlier-account"))
    const signingOut = await openTab()
    await emit(1, snapshot("earlier-account"))
    // Signing out reloads that tab. The other one keeps the stream of the earlier account.
    signingOut.leave()
    await browser.settle()
    const later = await openTab()
    await emit(1, change("earlier-private"))
    expect(later.seen).toEqual([])
    await emit(2, snapshot("later-account"))
    await emit(1, change("earlier-late"))

    expect(later.seen).toEqual(["later-account"])
    expect(remaining.seen).toEqual(["earlier-account", "earlier-account", "earlier-private", "later-account"])
    expect(browser.openSources()).toEqual([2])
  })

  it("keeps the stream in use when the server refuses a new one, and does not ask again", async () => {
    const first = await openTab()
    await emit(0, snapshot("one"))
    const second = await openTab()
    browser.source(1).refuse()
    await browser.settle()
    expect(browser.sources()).toBe(2)
    await emit(0, change("kept"))
    expect(first.seen).toEqual(["one", "kept"])
    expect(second.seen).toEqual([])

    const third = await openTab()
    await emit(2, snapshot("two"))
    expect(second.seen).toEqual(["two"])
    expect(third.seen).toEqual(["two"])
  })

  it("lets a page kept for the back button give up the lead and join again", async () => {
    const { first, second } = await twoTabs()
    browser.hide(0)
    await browser.settle()
    await emit(2, snapshot("three"))
    expect(second.seen.at(-1)).toBe("three")
    expect(first.seen.at(-1)).toBe("two")

    browser.show(0)
    await browser.settle()
    await emit(3, snapshot("four"))
    expect(first.seen.at(-1)).toBe("four reconnected")
    expect(second.seen.at(-1)).toBe("four")
    expect(browser.openSources()).toEqual([3])
  })

  it("ignores a channel message that does not follow the schema", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { second } = await twoTabs()
    browser.post({ kind: "snapshot", data: snapshot("forged") })
    await browser.settle()

    expect(second.seen).toEqual(["two"])
    expect(report).toHaveBeenCalled()
  })

  it("keeps a stream per tab where the page has no Web Locks", async () => {
    browser = fakeBrowser({ locks: false })
    const first = await openTab()
    const second = await openTab()
    await emit(0, snapshot("one"))
    await emit(1, snapshot("two"))

    expect(first.seen).toEqual(["one"])
    expect(second.seen).toEqual(["two"])
    expect(browser.openSources()).toEqual([0, 1])
  })
})
