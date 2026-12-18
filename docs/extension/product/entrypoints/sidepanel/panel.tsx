import type { MarkColor } from "@easter-review-desk-mcp/contract/domain/mark"
import { Effect, Option } from "effect"
import { SquareDashedMousePointer } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Separator } from "@/components/ui/separator"
import { TargetSelect } from "./components/target-select"
import { SubmitFeedback, type SubmitStatus } from "./components/submit-feedback"
import { ScrollArea } from "./components/ui/scroll-area"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select"
import { Textarea } from "./components/ui/textarea"
import { Toggle } from "./components/ui/toggle"
import { restrictedPage } from "../../lib/live/capture/page-access.ts"
import {
  decodeCaptureReply,
  decodePageMessage,
  defaultMarkColor,
  livePanelPort,
  type LiveMark,
  type PanelMessage,
} from "../../lib/live/capture/messages.ts"
import { submissionRequest, type SubmissionMark } from "../../lib/live/submit/request.ts"
import { submitToDesk } from "../../lib/live/submit/send.ts"
import { watchDeskChoices, type DeskChoices } from "../../lib/live/submit/snapshot.ts"

const markColors: { value: MarkColor; label: string; swatch: string }[] = [
  { value: "red", label: "Piros", swatch: "bg-mark-red" },
  { value: "blue", label: "Kék", swatch: "bg-mark-blue" },
  { value: "green", label: "Zöld", swatch: "bg-mark-green" },
  { value: "yellow", label: "Sárga", swatch: "bg-mark-yellow" },
  { value: "purple", label: "Lila", swatch: "bg-mark-purple" },
]

interface ActiveTab {
  id: number
  url: string | undefined
  title: string
  restricted: boolean
}

type ShownMark = SubmissionMark

async function readActiveTab(): Promise<ActiveTab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.id === undefined) return null
  return {
    id: tab.id,
    url: tab.url,
    title: tab.title ?? "",
    restricted: restrictedPage(tab.url),
  }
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

async function pictureSize(dataUrl: string): Promise<{ width: number; height: number }> {
  const image = new Image()
  image.src = dataUrl
  try {
    await image.decode()
    return { width: image.naturalWidth, height: image.naturalHeight }
  } catch {
    return { width: 0, height: 0 }
  }
}

export function LivePanel() {
  const [tab, setTab] = useState<ActiveTab | null>(null)
  const [picking, setPicking] = useState(false)
  const [marks, setMarks] = useState<ShownMark[]>([])
  const [choices, setChoices] = useState<DeskChoices>({ sessions: [], issues: [] })
  const [sessionId, setSessionId] = useState("")
  const [issueKey, setIssueKey] = useState("")
  const [sending, setSending] = useState(false)
  const [status, setStatus] = useState<SubmitStatus>()
  const [choicesError, setChoicesError] = useState<string>()
  const port = useRef<chrome.runtime.Port | null>(null)
  const pending = useRef(new Set<string>())
  const draft = useRef<{ generation: number; tabId?: number; url?: string }>({ generation: 0 })

  const clearDraft = useCallback(() => {
    setMarks([])
    setSessionId("")
    setIssueKey("")
  }, [])

  const refresh = useCallback(async () => {
    port.current?.disconnect()
    port.current = null
    const generation = ++draft.current.generation
    draft.current.tabId = undefined
    const next = await readActiveTab()
    if (draft.current.generation !== generation) return
    draft.current.tabId = next?.id
    draft.current.url = next?.url
    setTab(next)
    setPicking(false)
    clearDraft()
    setStatus(undefined)
  }, [clearDraft])

  useEffect(() => {
    const controller = new AbortController()
    void watchDeskChoices(chrome.storage.local, {
      onChoices(next) {
        setChoices(next)
        setChoicesError(undefined)
      },
      onError: setChoicesError,
    }, controller.signal)
    return () => {
      controller.abort()
    }
  }, [])

  useEffect(() => {
    let current = true
    void refresh().catch(() => {
      if (current) setTab(null)
    })
    const onActivated = () => void refresh()
    const onUpdated = (updatedTabId: number, change: { url?: string; title?: string }) => {
      if (updatedTabId !== draft.current.tabId) return
      if (change.url !== undefined) void refresh()
      else if (change.title !== undefined) {
        const title = change.title
        setTab((active) => active?.id === updatedTabId ? { ...active, title } : active)
      }
    }
    chrome.tabs.onActivated.addListener(onActivated)
    chrome.tabs.onUpdated.addListener(onUpdated)
    return () => {
      current = false
      chrome.tabs.onActivated.removeListener(onActivated)
      chrome.tabs.onUpdated.removeListener(onUpdated)
    }
  }, [refresh])

  useEffect(() => {
    const accept = async (tabId: number, url: string | undefined, mark: LiveMark) => {
      if (pending.current.has(mark.id)) return
      if (draft.current.tabId !== tabId || draft.current.url !== url) {
        await sendToTab(tabId, { live: "discarded", id: mark.id })
        return
      }
      const generation = draft.current.generation
      pending.current.add(mark.id)
      try {
        const dataUrl = await requestPicture(tabId)
        if (dataUrl === undefined) {
          await sendToTab(tabId, { live: "discarded", id: mark.id })
          return
        }
        const size = await pictureSize(dataUrl)
        if (draft.current.generation !== generation || draft.current.tabId !== tabId) {
          await sendToTab(tabId, { live: "discarded", id: mark.id })
          return
        }
        setMarks((shown) =>
          draft.current.generation !== generation || shown.some((item) => item.mark.id === mark.id)
            ? shown
            : [...shown, { mark, dataUrl, color: defaultMarkColor, note: "", ...size }],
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
      void accept(sender.tab.id, sender.tab.url, message.mark)
    }
    chrome.runtime.onMessage.addListener(listener)
    return () => {
      chrome.runtime.onMessage.removeListener(listener)
    }
  }, [])

  async function changePicking(next: boolean) {
    if (!tab || tab.restricted || draft.current.tabId !== tab.id || draft.current.url !== tab.url) return
    const generation = draft.current.generation
    const enabled = await chrome.tabs.sendMessage(tab.id, { live: "mode", picking: next })
      .then(() => next, () => false)
    if (draft.current.generation !== generation) {
      if (enabled) await sendToTab(tab.id, { live: "mode", picking: false })
      return
    }
    if (enabled && !port.current) {
      const connection = chrome.tabs.connect(tab.id, { name: livePanelPort })
      port.current = connection
      connection.onDisconnect.addListener(() => {
        if (port.current !== connection) return
        port.current = null
        setPicking(false)
      })
    }
    setPicking(enabled)
  }

  function changeColor(id: string, color: MarkColor) {
    if (!tab || draft.current.tabId !== tab.id) return
    setMarks((shown) => shown.map((item) => (item.mark.id === id ? { ...item, color } : item)))
    void sendToTab(tab.id, { live: "color", id, color })
  }

  function changeNote(id: string, note: string) {
    setMarks((shown) => shown.map((item) => (item.mark.id === id ? { ...item, note } : item)))
  }

  async function submit() {
    if (!tab || tab.url === undefined || draft.current.tabId !== tab.id || draft.current.url !== tab.url || sending || marks.length === 0) return
    const generation = draft.current.generation
    setSending(true)
    setStatus(undefined)
    try {
      const outcome = await submitToDesk(
        chrome.storage.local,
        submissionRequest({
          pageUrl: tab.url,
          pageTitle: tab.title,
          marks,
          sessionId: sessionId === "" ? undefined : sessionId,
          issueKey: issueKey === "" ? undefined : issueKey,
        }),
      )
      if (draft.current.generation !== generation) return
      if (outcome.ok) {
        draft.current.generation += 1
        clearDraft()
        setStatus({ kind: "success" })
      } else {
        setStatus({ kind: "error", message: outcome.message })
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col" data-slot="live-panel" data-tab-id={tab?.id}>
      <header className="flex shrink-0 flex-col gap-1 p-4" data-slot="panel-header">
        <h1 className="text-base font-semibold">Review Desk</h1>
        {tab?.url !== undefined && <p className="truncate text-sm text-muted-foreground">{tab.url}</p>}
      </header>
      <div className="shrink-0 px-4">
        <Toggle
          className="min-w-[151px]"
          variant="outline"
          pressed={picking}
          disabled={!tab || tab.restricted}
          onPressedChange={(next) => {
            void changePicking(next)
          }}
        >
          <SquareDashedMousePointer data-icon="inline-start" />
          Jelölés rajzolása
        </Toggle>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 p-4">
          {marks.map((item, index) => (
            <article
              key={item.mark.id}
              className="flex flex-col gap-3 rounded-xl bg-card p-3 text-card-foreground ring-1 ring-foreground/10"
              data-slot="mark"
              data-mark-id={item.mark.id}
              data-mark-kind={item.mark.kind}
            >
              <h2 className="text-sm leading-snug font-medium">{index + 1}. jelölés</h2>
              <div className="flex justify-center overflow-hidden rounded-md border border-border" data-slot="mark-preview">
                <div className="relative max-w-full">
                  <img src={item.dataUrl} alt="A megjelölt oldal képe" className="block h-auto max-h-[158px] w-auto max-w-full" />
                  {item.mark.w > 0 && item.mark.h > 0 && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute border-2"
                      style={{
                        borderColor: `var(--mark-${item.color})`,
                        left: `${String(item.mark.x * 100)}%`,
                        top: `${String(item.mark.y * 100)}%`,
                        width: `${String(item.mark.w * 100)}%`,
                        height: `${String(item.mark.h * 100)}%`,
                      }}
                    />
                  )}
                </div>
              </div>
              <Field>
                <FieldLabel htmlFor={`color-${item.mark.id}`}>Szín</FieldLabel>
                <Select
                  items={markColors}
                  value={item.color}
                  disabled={sending}
                  onValueChange={(color) => { if (color) changeColor(item.mark.id, color) }}
                >
                  <SelectTrigger id={`color-${item.mark.id}`} className="w-full">
                    <span className="size-3 rounded-full" style={{ backgroundColor: `var(--mark-${item.color})` }} />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {markColors.map(({ value, label, swatch }) => (
                        <SelectItem key={value} value={value}>
                          <span className={`size-3 rounded-full ${swatch}`} />
                          {label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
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
          <Separator />
          <section className="flex flex-col gap-4" data-slot="assignment">
            <FieldSet>
              <FieldLegend>Mihez tartozik?</FieldLegend>
              <FieldDescription>
                Nem kötelező. Üresen hagyva a „Nem hozzárendelt” csoportba kerül.
              </FieldDescription>
              <FieldGroup className="gap-[19.75px]">
                <TargetSelect
                  id="session-select"
                  label="Munkamenet"
                  choices={choices.sessions}
                  value={sessionId}
                  onChange={setSessionId}
                  disabled={sending}
                />
                <TargetSelect
                  id="issue-select"
                  label="Issue"
                  choices={choices.issues}
                  value={issueKey}
                  onChange={setIssueKey}
                  disabled={sending}
                />
              </FieldGroup>
            </FieldSet>
            <SubmitFeedback choicesError={choicesError} status={status} />
            <Button
              className="w-full"
              type="button"
              disabled={sending || marks.length === 0}
              onClick={() => {
                void submit()
              }}
            >
              Beküldés
            </Button>
          </section>
        </div>
      </ScrollArea>
    </div>
  )
}
