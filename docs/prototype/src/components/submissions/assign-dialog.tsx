import { useRef, useState, type RefObject } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "@/components/ui/toast"
import { useDesk } from "@/lib/desk-context"
import { assignmentLabel } from "@/lib/submission-view"

const none = "none"

type Choice = { value: string; label: string }
function AssignmentSelect({
  id,
  label,
  value,
  onChange,
  choices,
}: {
  id: string
  label: string
  value: string
  onChange(value: string): void
  choices: Choice[]
}) {
  const items = [{ value: none, label: "Nincs megadva" }, ...choices]
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        items={items}
        value={value}
        onValueChange={(next) => {
          if (next) onChange(next)
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

function useAssignment(id: string) {
  const { state, dispatch } = useDesk()
  const [open, setOpen] = useState(false)
  const pending = useRef<{ sessionId?: string; issueKey?: string } | null>(null)
  const [session, setSession] = useState(none)
  const [issue, setIssue] = useState(none)
  function changeOpen(next: boolean) {
    setOpen(next)
  }
  function save() {
    const assignment = {
      sessionId: session === none ? undefined : session,
      issueKey: issue === none ? undefined : issue,
    }
    const label = assignmentLabel(state, assignment)
    pending.current = assignment
    changeOpen(false)
    toast.add({ title: "Beküldés hozzárendelve", description: label })
  }
  function closeComplete(isOpen: boolean) {
    if (!isOpen && pending.current) {
      dispatch({ type: "assign-submission", id, ...pending.current })
    }
    if (!isOpen) {
      setSession(none)
      setIssue(none)
    }
  }
  return {
    state,
    open,
    pending,
    session,
    issue,
    setSession,
    setIssue,
    changeOpen,
    save,
    closeComplete,
  }
}

function AssignmentFields({
  id,
  form,
}: {
  id: string
  form: Pick<
    ReturnType<typeof useAssignment>,
    "state" | "session" | "issue" | "setSession" | "setIssue"
  >
}) {
  return (
    <FieldGroup>
      <AssignmentSelect
        id={`session-${id}`}
        label="Munkamenet"
        value={form.session}
        onChange={form.setSession}
        choices={form.state.sessions.map((item) => ({
          value: item.id,
          label: item.name,
        }))}
      />
      <AssignmentSelect
        id={`issue-${id}`}
        label="Issue"
        value={form.issue}
        onChange={form.setIssue}
        choices={form.state.issues.map((item) => ({
          value: item.key,
          label: `${item.key} · ${item.title}`,
        }))}
      />
    </FieldGroup>
  )
}

export function AssignDialog({
  id,
  pageTitle,
  assignedHeading,
}: {
  id: string
  pageTitle: string
  assignedHeading: RefObject<HTMLHeadingElement | null>
}) {
  const form = useAssignment(id)
  return (
    <Dialog
      open={form.open}
      onOpenChange={form.changeOpen}
      onOpenChangeComplete={form.closeComplete}
    >
      <DialogTrigger
        render={<Button aria-label={`Hozzárendelés: ${pageTitle}`} />}
      >
        Hozzárendelés
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        finalFocus={() =>
          form.pending.current ? assignedHeading.current : true
        }
      >
        <DialogHeader>
          <DialogTitle>Mihez tartozik?</DialogTitle>
          <DialogDescription>
            {`Beküldés: ${pageTitle}. Válassz munkamenetet, issue-t vagy mindkettőt. Az egyik is elég.`}
          </DialogDescription>
        </DialogHeader>
        <AssignmentFields id={id} form={form} />
        <DialogFooter>
          <Button variant="outline" onClick={() => form.changeOpen(false)}>
            Mégse
          </Button>
          <Button
            disabled={form.session === none && form.issue === none}
            onClick={form.save}
          >
            Hozzárendelés
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
