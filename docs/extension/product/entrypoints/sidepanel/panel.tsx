import { Effect, Option } from "effect"
import { useCallback, useEffect, useRef, useState } from "react"
import { Field, FieldLabel } from "@/components/ui/field"
import { ScrollArea } from "./components/ui/scroll-area"
import { Textarea } from "./components/ui/textarea"
import { Toggle } from "./components/ui/toggle"
import { restrictedPage } from "../../lib/live/capture/page-access.ts"
import {
  decodeCaptureReply,
  decodePageMessage,
  type LiveMark,
  type PanelMessage,
} from "../../lib/live/capture/messages.ts"

interface ActiveTab {
  id: number
  url: string | undefined
  restricted: boolean
}

interface ShownMark {
  mark: LiveMark
  dataUrl: string
  note: string
}

async function readActiveTab(): Promise<ActiveTab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.id === undefined) return null
  return { id: tab.id, url: tab.url, restricted: restrictedPage(tab.url) }
}

async function sendToTab(tabId: number, message: PanelMessage) {
  try {
    await chrome.tabs.sendMessage(tabId, message)
  } catch {
    // The page closed between the mark and the answer; its picture stays in the panel.
  }
}

async function requestPicture(tabId: number): Promise<string | undefined> {
  const id = crypto.randomUUID()
  let reply: unknown
  try {
    reply = await chrome.runtime.sendMessage({ live: "capture", id, tabId })
  } catch {
    return undefined
  }
  const answer = Option.getOrUndefined(Effect.runSync(Effect.option(decodeCaptureReply(reply))))
  return answer?.live === "captured" && answer.id === id ? answer.dataUrl : undefined
}

export function LivePanel() {
  const [tab, setTab] = useState<ActiveTab | null>(null)
  const [picking, setPicking] = useState(false)
  const [marks, setMarks] = useState<ShownMark[]>([])
  const pending = useRef(new Set<string>())

  const refresh = useCallback(async () => {
    const next = await readActiveTab()
    setTab(next)
    setPicking(false)
    setMarks([])
  }, [])

  useEffect(() => {
    let current = true
    void refresh().catch(() => {
      if (current) setTab(null)
    })
    const onActivated = () => void refresh()
    const onUpdated = (updatedTabId: number, change: { url?: string }) => {
      if (change.url !== undefined && updatedTabId === tab?.id) void refresh()
    }
    chrome.tabs.onActivated.addListener(onActivated)
    chrome.tabs.onUpdated.addListener(onUpdated)
    return () => {
      current = false
      chrome.tabs.onActivated.removeListener(onActivated)
      chrome.tabs.onUpdated.removeListener(onUpdated)
    }
  }, [refresh, tab?.id])

  useEffect(() => {
    const accept = async (tabId: number, mark: LiveMark) => {
      if (pending.current.has(mark.id)) return
      pending.current.add(mark.id)
      try {
        const dataUrl = await requestPicture(tabId)
        if (dataUrl === undefined) {
          await sendToTab(tabId, { live: "discarded", id: mark.id })
          return
        }
        setMarks((shown) =>
          shown.some((item) => item.mark.id === mark.id) ? shown : [...shown, { mark, dataUrl, note: "" }],
        )
        await sendToTab(tabId, { live: "accepted", id: mark.id })
      } finally {
        pending.current.delete(mark.id)
      }
    }

    const listener = (value: unknown, sender: chrome.runtime.MessageSender, respond: (response?: unknown) => void) => {
      if (sender.id !== chrome.runtime.id || sender.tab?.id === undefined) return
      const message = Option.getOrUndefined(Effect.runSync(Effect.option(decodePageMessage(value))))
      if (!message) return
      respond(true)
      void accept(sender.tab.id, message.mark)
    }
    chrome.runtime.onMessage.addListener(listener)
    return () => {
      chrome.runtime.onMessage.removeListener(listener)
    }
  }, [])

  async function changePicking(next: boolean) {
    if (!tab || tab.restricted) return
    if (next) {
      try {
        await chrome.tabs.sendMessage(tab.id, { live: "mode", picking: true })
        setPicking(true)
      } catch {
        setPicking(false)
      }
      return
    }
    await sendToTab(tab.id, { live: "mode", picking: false })
    setPicking(false)
  }

  function changeNote(id: string, note: string) {
    setMarks((shown) => shown.map((item) => (item.mark.id === id ? { ...item, note } : item)))
  }

  return (
    <div className="flex h-full min-h-0 flex-col" data-slot="live-panel" data-tab-id={tab?.id}>
      <header className="shrink-0 border-b px-4 py-3" data-slot="panel-header">
        <h1 className="text-base font-semibold">Review Desk</h1>
        {tab?.url !== undefined && <p className="truncate text-xs text-muted-foreground">{tab.url}</p>}
      </header>
      <div className="shrink-0 px-4 py-3">
        <Toggle
          variant="outline"
          pressed={picking}
          disabled={!tab || tab.restricted}
          onPressedChange={(next) => {
            void changePicking(next)
          }}
        >
          Jelölés rajzolása
        </Toggle>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-3 px-4 pb-4">
          {marks.map((item, index) => (
            <article
              key={item.mark.id}
              className="flex flex-col gap-3 rounded-lg border bg-card p-3 text-card-foreground"
              data-slot="mark"
              data-mark-id={item.mark.id}
              data-mark-kind={item.mark.kind}
            >
              <h2 className="text-sm font-semibold">{index + 1}. jelölés</h2>
              <div className="relative overflow-hidden rounded-md border">
                <img src={item.dataUrl} alt="A megjelölt oldal képe" className="block h-auto w-full" />
                {item.mark.w > 0 && item.mark.h > 0 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute border-2 border-mark-blue"
                    style={{
                      left: `${String(item.mark.x * 100)}%`,
                      top: `${String(item.mark.y * 100)}%`,
                      width: `${String(item.mark.w * 100)}%`,
                      height: `${String(item.mark.h * 100)}%`,
                    }}
                  />
                )}
              </div>
              <Field>
                <FieldLabel htmlFor={`note-${item.mark.id}`}>Megjegyzés</FieldLabel>
                <Textarea
                  id={`note-${item.mark.id}`}
                  value={item.note}
                  onChange={(event) => {
                    changeNote(item.mark.id, event.currentTarget.value)
                  }}
                />
              </Field>
            </article>
          ))}
        </div>
      </ScrollArea>
    </div>
  )
}
