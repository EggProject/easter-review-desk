import { ReviewDeskLogo } from "@easter-review-desk/web/review-desk-logo"
import { Alert, AlertDescription } from "@easter-review-desk/web/ui/alert"
import { Button } from "@easter-review-desk/web/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@easter-review-desk/web/ui/empty"
import { FieldDescription, FieldGroup, FieldLegend, FieldSet } from "@easter-review-desk/web/ui/field"
import { Kbd } from "@easter-review-desk/web/ui/kbd"
import { ScrollArea } from "@easter-review-desk/web/ui/scroll-area"
import { Separator } from "@easter-review-desk/web/ui/separator"
import { Check, CircleAlert, RotateCw, SquareDashedMousePointer } from "lucide-react"
import { useEffect, useState } from "react"
import { observeDeskChoices } from "../../live/submit/observe.ts"
import type { followPreferences } from "../../preferences/follow.ts"
import type { DeskChoices } from "../../live/submit/snapshot.ts"
import { MarkCard } from "./mark-card.tsx"
import { observePanelTabs } from "./observe-tabs.ts"
import { SubmitFeedback } from "./submit-feedback.tsx"
import type { PanelSnapshot } from "./tab-draft.ts"
import { TargetSelect } from "./target-select.tsx"

const noChoices: DeskChoices = { sessions: [], issues: [] }

export function LivePanel({ preferences }: { preferences: ReturnType<typeof followPreferences> }) {
  const [draft, setDraft] = useState<PanelSnapshot>()
  const [choices, setChoices] = useState(noChoices)
  const [choicesError, setChoicesError] = useState<string>()

  useEffect(() => {
    const tabs = observePanelTabs(setDraft)
    const stop = observeDeskChoices({
      preferences,
      onChoices(next) {
        setChoices(next)
        setChoicesError(undefined)
      },
      onError: setChoicesError,
      onReset() {
        setChoices(noChoices)
        setChoicesError(undefined)
        tabs.resetTargets()
      },
    })
    return () => {
      stop()
      tabs.stop()
    }
  }, [preferences])

  const tab = draft?.tab
  const sending = draft?.sending ?? false
  const picking = draft?.picking ?? false
  return (
    <main className="flex h-full min-h-0 flex-col" data-slot="live-panel" data-tab-id={tab?.id}>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <header className="flex shrink-0 flex-col gap-1 p-4" data-slot="panel-header">
          <h1 className="flex items-center gap-2 text-lg font-semibold">
            Review Desk
            <ReviewDeskLogo variant="mark" className="size-6 shrink-0" />
          </h1>
          {tab?.url !== undefined && <p className="truncate text-sm text-muted-foreground" title={tab.url}>{tab.url}</p>}
        </header>
        <div className="flex shrink-0 flex-col gap-3 px-4">
          <Button
            size="lg"
            className="h-11 w-full aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-2 aria-pressed:ring-offset-background"
            aria-pressed={picking}
            aria-describedby={tab?.restricted || draft?.needsReload ? "drawing-help" : undefined}
            disabled={!tab || tab.restricted || draft.changingMode || sending}
            onClick={() => { void draft?.actions.togglePicking() }}
          >
            {picking
              ? <Check aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />
              : <SquareDashedMousePointer aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />}
            Jelölés rajzolása
          </Button>
          {tab?.restricted && (
            <p id="drawing-help" className="text-sm text-muted-foreground">Ezen az oldalon a Chrome nem engedi a jelölést.</p>
          )}
          {(draft?.needsReload || draft?.drawingError) && (
            <Alert variant="warning">
              <CircleAlert aria-hidden="true" strokeWidth={1.75} />
              <AlertDescription className="flex flex-col items-start gap-2" id="drawing-help">
                {draft.drawingError ?? "Töltsd újra az oldalt a jelöléshez"}
                {draft.needsReload && (
                  <Button variant="outline" size="sm" onClick={() => { void draft.actions.reload() }}>
                    <RotateCw aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />
                    Oldal újratöltése
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
        </div>
        <ScrollArea className="min-h-32 flex-1" key={tab?.id}>
          <div className="flex flex-col gap-4 p-4">
            {draft && draft.marks.length === 0 && !draft.tab.restricted && (
              <Empty className="px-0 py-2">
                <EmptyHeader>
                  <EmptyTitle>{picking ? "Rajzolás bekapcsolva" : "Még nincs jelölés"}</EmptyTitle>
                  <EmptyDescription>
                    {!picking && "Kapcsold be a rajzolást. "}
                    Kattints egy elemre az oldalon, vagy húzz keretet egy terület köré.
                    A rajzolást az <Kbd>Esc</Kbd> billentyűvel állíthatod le.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
            {draft?.marks.map((item, index) => (
              <MarkCard key={item.mark.id} item={item} position={index + 1} sending={sending} actions={draft.actions} />
            ))}
            <Separator />
            <section data-slot="assignment">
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
                    value={draft?.sessionId ?? ""}
                    onChange={value => { draft?.actions.setSession(value) }}
                    disabled={!tab || sending}
                  />
                  <TargetSelect
                    id="issue-select"
                    label="Feladat"
                    choices={choices.issues}
                    value={draft?.issueKey ?? ""}
                    onChange={value => { draft?.actions.setIssue(value) }}
                    disabled={!tab || sending}
                  />
                </FieldGroup>
              </FieldSet>
            </section>
          </div>
        </ScrollArea>
      </div>
      <SubmitFeedback choicesError={choicesError} draft={draft} />
    </main>
  )
}
