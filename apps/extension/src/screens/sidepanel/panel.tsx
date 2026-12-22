import { config } from "../../config/settings.ts"
import type { MarkColor } from "@easter-review-desk/contract/domain/mark"
import { Option } from "effect"
import { Check, Send, SquareDashedMousePointer } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { Button } from "@easter-review-desk/web/ui/button"
import { Card, CardAction, CardContent, CardHeader } from "@easter-review-desk/web/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@easter-review-desk/web/ui/field"
import { Separator } from "@easter-review-desk/web/ui/separator"
import { TargetSelect } from "./target-select"
import { SubmitFeedback, type SubmitStatus } from "./submit-feedback"
import { ScrollArea } from "@easter-review-desk/web/ui/scroll-area"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@easter-review-desk/web/ui/select"
import { Textarea } from "@easter-review-desk/web/ui/textarea"
import { readActiveTab, type ActiveTab } from "../../live/capture/active-tab.ts"
import { sendToTab } from "../../live/capture/send-to-tab.ts"
import { requestPicture } from "../../live/capture/request-picture.ts"
import { pictureSize } from "../../live/capture/picture-size.ts"
import { decodePageMessage, type LiveMark } from "../../live/capture/messages.ts"
import { defaultMarkColor, livePanelPort } from "../../live/capture/panel-message.ts"
import { submissionRequest, type SubmissionMark } from "../../live/submit/request.ts"
import { submitToDesk } from "../../live/submit/send.ts"
import { watchDeskChoices, type DeskChoices } from "../../live/submit/snapshot.ts"

const markColors: { value: MarkColor; label: string; swatch: string }[] = [
  { value: "red", label: "Piros", swatch: "bg-mark-red" },
  { value: "blue", label: "Kék", swatch: "bg-mark-blue" },
  { value: "green", label: "Zöld", swatch: "bg-mark-green" },
  { value: "yellow", label: "Sárga", swatch: "bg-mark-yellow" },
  { value: "purple", label: "Lila", swatch: "bg-mark-purple" },
]

type ShownMark = SubmissionMark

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
    void watchDeskChoices(chrome.storage[config.storageArea], {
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
      const message = Option.getOrUndefined(decodePageMessage(value))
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
        chrome.storage[config.storageArea],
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
        <h1 className="text-lg font-semibold">Review Desk</h1>
        {tab?.url !== undefined && <p className="truncate text-sm text-muted-foreground" title={tab.url}>{tab.url}</p>}
      </header>
      <div className="shrink-0 px-4">
        <Button
          size="lg"
          className="h-11 w-full aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-2 aria-pressed:ring-offset-background"
          aria-pressed={picking}
          disabled={!tab || tab.restricted}
          onClick={() => {
            void changePicking(!picking)
          }}
        >
          {picking
            ? <Check aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />
            : <SquareDashedMousePointer aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />}
          Jelölés rajzolása
        </Button>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 p-4">
          {marks.length === 0 && tab && !tab.restricted && (
            <p className="text-sm text-muted-foreground">
              {picking
                ? "Kattints egy elemre az oldalon, vagy húzz keretet a kijelölt terület köré."
                : "A rajzolás bekapcsolása után egy kattintással jelölhetsz meg egy elemet, húzással pedig egy területet."}
            </p>
          )}
          {marks.map((item, index) => (
            <article
              key={item.mark.id}
              className="@container"
              data-slot="mark"
              data-mark-id={item.mark.id}
              data-mark-kind={item.mark.kind}
            >
              <Card size="sm" className="border-s-4" style={{ borderInlineStartColor: `var(--mark-${item.color})` }}>
                <CardHeader className="items-center">
                  <h2 className="text-sm leading-snug font-medium">{index + 1}. jelölés</h2>
                  <CardAction className="row-span-1">
                    <Select
                      items={markColors}
                      value={item.color}
                      disabled={sending}
                      onValueChange={(color) => { if (color) changeColor(item.mark.id, color) }}
                    >
                      <SelectTrigger id={`color-${item.mark.id}`} size="sm" aria-label="Szín">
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
                  </CardAction>
                </CardHeader>
                <CardContent className="grid gap-3 @3xs:grid-cols-2">
                  <div className="flex items-center justify-center overflow-hidden rounded-md border border-border bg-muted" data-slot="mark-preview">
                    <div className="relative max-w-full">
                      <img src={item.dataUrl} alt="A megjelölt oldal képe" className="block h-auto max-h-36 w-auto max-w-full" />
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
                  <Field className="min-w-0">
                    <FieldLabel htmlFor={`note-${item.mark.id}`}>Megjegyzés</FieldLabel>
                    <Textarea
                      className="flex-1"
                      id={`note-${item.mark.id}`}
                      value={item.note}
                      onChange={(event) => {
                        changeNote(item.mark.id, event.currentTarget.value)
                      }}
                    />
                  </Field>
                </CardContent>
              </Card>
            </article>
          ))}
          <Separator />
          <section className="flex flex-col gap-4" data-slot="assignment">
            <FieldSet>
              <FieldLegend>Mihez tartozik?</FieldLegend>
              <FieldDescription>
                Nem kötelező. Üresen hagyva a „Nem hozzárendelt” csoportba kerül.
              </FieldDescription>
              <FieldGroup className="gap-4">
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
              variant={marks.length === 0 ? "secondary" : "default"}
              size="lg"
              type="button"
              disabled={sending || marks.length === 0}
              onClick={() => {
                void submit()
              }}
            >
              <Send aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />
              Beküldés
            </Button>
          </section>
        </div>
      </ScrollArea>
    </div>
  )
}
