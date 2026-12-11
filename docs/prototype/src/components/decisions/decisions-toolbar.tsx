import { Search } from "lucide-react"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useDesk } from "@/lib/desk-context"
import type { Outcome } from "@/lib/types"

export type DecisionsFilter = {
  query: string
  issue: string
  outcome: Outcome | "all"
}
const outcomes = [
  { value: "all", label: "Mind" },
  { value: "accepted", label: "Elfogadva" },
  { value: "accepted-with-changes", label: "Változtatással" },
  { value: "rejected", label: "Elutasítva" },
] as const

function IssueSelect({
  issue,
  onChange,
}: {
  issue: string
  onChange(issue: string): void
}) {
  const { state } = useDesk()
  const issues = [
    { value: "all", label: "Minden issue" },
    ...state.issues.map((issue) => ({
      value: issue.key,
      label: `${issue.key} · ${issue.title}`,
    })),
  ]
  return (
    <Select
      items={issues}
      value={issue}
      onValueChange={(value) => {
        if (value) onChange(value)
      }}
    >
      <SelectTrigger aria-label="Issue" className="max-w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {issues.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

export function DecisionsToolbar({
  filter,
  onChange,
}: {
  filter: DecisionsFilter
  onChange(patch: Partial<DecisionsFilter>): void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FieldGroup className="w-full sm:w-64">
        <Field>
          <FieldLabel className="sr-only" htmlFor="decisions-query">
            Keresés a döntések között
          </FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              id="decisions-query"
              type="search"
              placeholder="Keresés a döntések között"
              value={filter.query}
              onChange={(event) => onChange({ query: event.target.value })}
            />
          </InputGroup>
        </Field>
      </FieldGroup>
      <IssueSelect
        issue={filter.issue}
        onChange={(issue) => onChange({ issue })}
      />
      <ToggleGroup
        aria-label="Döntés eredménye"
        variant="outline"
        size="sm"
        className="flex-wrap"
        value={[filter.outcome]}
        onValueChange={([value]) => {
          const outcome = outcomes.find((outcome) => outcome.value === value)
          if (outcome) onChange({ outcome: outcome.value })
        }}
      >
        {outcomes.map(({ value, label }) => (
          <ToggleGroupItem key={value} value={value}>
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
