import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { useId, useRef, useState, type RefObject } from "react"
import type { Submission } from "@easter-review-desk/domain-schemas/submission"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/components/ui/toast"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { failureOf } from "@easter-review-desk/review-state/lib/response-error"
import { assignSubmission } from "@easter-review-desk/review-state/lib/submission-view"

const none = "none"
const choicePrefix = "id:"
const choiceValue = (target: string | undefined) => target === undefined ? none : choicePrefix + target

function AssignmentNotice({ result }: { result: "assigned" | "missing" | "failed" }) {
  const { t } = useTranslation("web")
  switch (result) {
    case "assigned": return t("navigation.submission.assigned")
    case "missing": return t("navigation.submission.missing")
    case "failed": return t("navigation.submission.failed")
  }
}

function AssignmentSelect({
  label,
  choices,
  value,
  onChange,
  disabled,
}: {
  label: string
  choices: readonly string[]
  value: string | undefined
  onChange: (value: string | undefined) => void
  disabled: boolean
}) {
  const { t } = useTranslation("web")
  const id = useId()
  const items = [{ value: none, label: t("navigation.submission.unset") }, ...choices.map((choice) => ({ value: choiceValue(choice), label: choice }))]
  return (
    <Field data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        items={items}
        value={choiceValue(value)}
        onValueChange={(next) => { if (next) onChange(next === none ? undefined : next.slice(choicePrefix.length)) }}
        disabled={disabled}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent {...config.popup} {...config.select}>
          <SelectGroup>
            {items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

export function AssignDialog({
  submission,
  opener,
  assignedHeading,
  onClosed,
}: {
  submission: Submission
  opener: HTMLButtonElement
  assignedHeading: RefObject<HTMLHeadingElement | null>
  onClosed: () => void
}) {
  const { t } = useTranslation("web")
  const { state } = useDesk()
  const [open, setOpen] = useState(true)
  const [session, setSession] = useState<string>()
  const [issue, setIssue] = useState<string>()
  const [sending, setSending] = useState(false)
  const inFlight = useRef(false)
  const saved = useRef(false)

  async function save() {
    if (inFlight.current || (session === undefined && issue === undefined)) return
    inFlight.current = true
    setSending(true)
    try {
      const { sessionId, issueKey } = await assignSubmission(submission.id, {
        sessionId: session,
        issueKey: issue,
      })
      saved.current = true
      setOpen(false)
      toast.add({
        title: <AssignmentNotice result="assigned" />,
        description: [sessionId, issueKey].filter((part) => part !== undefined).join(", "),
      })
    } catch (error: unknown) {
      const failure = failureOf(error)
      const missing = failure._tag === "RequestFailed" && failure.status === 404
      toast.add({
        type: "error",
        title: <AssignmentNotice result={missing ? "missing" : "failed"} />,
      })
    } finally {
      inFlight.current = false
      setSending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (inFlight.current) details.cancel()
        else setOpen(next)
      }}
      onOpenChangeComplete={(next) => { if (!next) onClosed() }}
    >
      <DialogContent
        showCloseButton={false}
        finalFocus={() => saved.current ? assignedHeading.current : opener}
      >
        <DialogHeader>
          <DialogTitle>{t("navigation.submission.title")}</DialogTitle>
          <DialogDescription>
            {t("navigation.submission.description", { pageTitle: submission.pageTitle })}
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <AssignmentSelect label={t("navigation.session")} choices={state.sessions.map(({ id }) => id)} value={session} onChange={setSession} disabled={sending} />
          <AssignmentSelect label={t("navigation.issue")} choices={state.issues.map(({ key }) => key)} value={issue} onChange={setIssue} disabled={sending} />
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" disabled={sending} onClick={() => { setOpen(false) }}>{t("navigation.submission.cancel")}</Button>
          <Button disabled={sending || (session === undefined && issue === undefined)} onClick={() => { void save() }}>{t("navigation.submission.assign")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
