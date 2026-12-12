import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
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

export function AssignDialog({ id }: { id: string }) {
  const { state, dispatch } = useDesk()
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState(none)
  const [issue, setIssue] = useState(none)
  function changeOpen(next: boolean) {
    setOpen(next)
    if (!next) {
      setSession(none)
      setIssue(none)
    }
  }
  function save() {
    const assignment = {
      sessionId: session === none ? undefined : session,
      issueKey: issue === none ? undefined : issue,
    }
    const label = assignmentLabel(state, assignment)
    changeOpen(false)
    dispatch({ type: "assign-submission", id, ...assignment })
    toast.add({ title: "Beküldés hozzárendelve", description: label })
  }
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger render={<Button />}>Hozzárendelés</DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Mihez tartozik?</DialogTitle>
        </DialogHeader>
        <FieldGroup>
          <AssignmentSelect
            id={`session-${id}`}
            label="Munkamenet"
            value={session}
            onChange={setSession}
            choices={state.sessions.map((item) => ({
              value: item.id,
              label: item.name,
            }))}
          />
          <AssignmentSelect
            id={`issue-${id}`}
            label="Issue"
            value={issue}
            onChange={setIssue}
            choices={state.issues.map((item) => ({
              value: item.key,
              label: `${item.key} · ${item.title}`,
            }))}
          />
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => changeOpen(false)}>
            Mégse
          </Button>
          <Button disabled={session === none && issue === none} onClick={save}>
            Hozzárendelés
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
