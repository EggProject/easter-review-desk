import { config } from "@/config"
import { useId, useRef, useState, type RefObject } from "react"
import type { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/components/ui/toast"
import { useDesk } from "@/lib/desk-context"
import { assignSubmission } from "@/lib/submission-view"

const none = "none"
const choicePrefix = "id:"
const choiceValue = (target: string | undefined) => target === undefined ? none : choicePrefix + target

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
  const id = useId()
  const items = [{ value: none, label: "Nincs megadva" }, ...choices.map((choice) => ({ value: choiceValue(choice), label: choice }))]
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
        title: "Beküldés hozzárendelve",
        description: [sessionId, issueKey].filter((part) => part !== undefined).join(", "),
      })
    } catch (error: unknown) {
      toast.add({
        type: "error",
        title: error instanceof Error ? error.message : String(error),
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
          <DialogTitle>Mihez tartozik?</DialogTitle>
          <DialogDescription>
            {`Beküldés: ${submission.pageTitle}. Válassz munkamenetet, issue-t vagy mindkettőt. Az egyik is elég.`}
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <AssignmentSelect label="Munkamenet" choices={state.sessions.map(({ id }) => id)} value={session} onChange={setSession} disabled={sending} />
          <AssignmentSelect label="Issue" choices={state.issues.map(({ key }) => key)} value={issue} onChange={setIssue} disabled={sending} />
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" disabled={sending} onClick={() => { setOpen(false) }}>Mégse</Button>
          <Button disabled={sending || (session === undefined && issue === undefined)} onClick={() => { void save() }}>Hozzárendelés</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
