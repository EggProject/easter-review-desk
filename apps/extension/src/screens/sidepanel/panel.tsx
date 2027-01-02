import type { DeskConnection } from "@easter-review-desk/extension-sign-in/extension-sign-in"
import { config } from "../../config/settings.ts"
import { Trans, useTranslation } from "@easter-review-desk/i18n/react"
import type { DeskFailure } from "@easter-review-desk/extension-sign-in/desk-failure"
import { ReviewDeskLogo } from "@easter-review-desk/web/review-desk-logo"
import { Alert, AlertDescription } from "@easter-review-desk/web/ui/alert"
import { Button } from "@easter-review-desk/web/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@easter-review-desk/web/ui/empty"
import { FieldDescription, FieldGroup, FieldLegend, FieldSet } from "@easter-review-desk/web/ui/field"
import { Kbd } from "@easter-review-desk/web/ui/kbd"
import { ScrollArea } from "@easter-review-desk/web/ui/scroll-area"
import { Separator } from "@easter-review-desk/web/ui/separator"
import { Check, CircleAlert, RotateCw, SquareDashedMousePointer } from "lucide-react"
import { Fragment, useEffect, useState } from "react"
import { observeDeskChoices } from "@easter-review-desk/tab-drafts/observe"
import type { followPreferences } from "@easter-review-desk/extension-sign-in/follow"
import type { DeskChoices } from "@easter-review-desk/tab-drafts/snapshot"
import { MarkCard } from "./mark-card.tsx"
import { observePanelTabs } from "@easter-review-desk/chrome-integration/observe-tabs"
import { SubmitFeedback } from "./submit-feedback.tsx"
import type { PanelSnapshot } from "@easter-review-desk/tab-drafts/tab-drafts"
import { TargetSelect } from "./target-select.tsx"

const noChoices: DeskChoices = { sessions: [], issues: [] }

export function LivePanel({ connection, preferences }: {
  connection: DeskConnection
  preferences: ReturnType<typeof followPreferences>
}) {
  const [draft, setDraft] = useState<PanelSnapshot>()
  const [choices, setChoices] = useState(noChoices)
  const [choicesError, setChoicesError] = useState<DeskFailure>()

  useEffect(() => {
    const tabs = observePanelTabs(connection, config, setDraft)
    const stop = observeDeskChoices(connection, {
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
  }, [connection, preferences])

  return <Panel draft={draft} choices={choices} choicesError={choicesError} />
}

export function Panel({ draft, choices, choicesError }: {
  draft: PanelSnapshot | undefined
  choices: DeskChoices
  choicesError: DeskFailure | undefined
}) {
  const { t } = useTranslation("extension")
  const tab = draft?.tab
  const sending = draft?.sending ?? false
  const picking = draft?.picking ?? false
  return (
    <main className="flex h-full min-h-0 flex-col" data-slot="live-panel" data-tab-id={tab?.id}>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <header className="flex shrink-0 flex-col gap-1 p-4" data-slot="panel-header">
          <h1 className="flex items-center gap-2 text-lg font-semibold">
            {t("brand", { ns: "common" })}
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
            {t("panel.draw")}
          </Button>
          {tab?.restricted && (
            <p id="drawing-help" className="text-sm text-muted-foreground">{t("panel.restricted")}</p>
          )}
          {(draft?.needsReload || draft?.drawingError) && (
            <Alert variant="warning">
              <CircleAlert aria-hidden="true" strokeWidth={1.75} />
              <AlertDescription className="flex flex-col items-start gap-2" id="drawing-help">
                {draft.drawingError === "CaptureFailed" ? t("panel.captureFailed")
                  : draft.drawingError === "ReloadFailed" ? t("panel.reloadFailed") : t("panel.reloadHint")}
                {draft.needsReload && (
                  <Button variant="outline" size="sm" onClick={() => { void draft.actions.reload() }}>
                    <RotateCw aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />
                    {t("panel.reload")}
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
                  <EmptyTitle>{picking ? t("panel.enabled") : t("panel.empty")}</EmptyTitle>
                  <EmptyDescription>
                    {picking
                      ? <Trans ns="extension" i18nKey="panel.instructions" components={{ key: <Kbd /> }} />
                      : <Trans ns="extension" i18nKey="panel.start" components={{ intro: <Fragment />, key: <Kbd /> }} />}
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
                <FieldLegend>{t("panel.assignment")}</FieldLegend>
                <FieldDescription>
                  {t("panel.assignmentHint")}
                </FieldDescription>
                <FieldGroup className="gap-4">
                  <TargetSelect
                    id="session-select"
                    label={t("panel.session")}
                    choices={choices.sessions}
                    value={draft?.sessionId ?? ""}
                    onChange={value => { draft?.actions.setSession(value) }}
                    disabled={!tab || sending}
                  />
                  <TargetSelect
                    id="issue-select"
                    label={t("panel.issue")}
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
