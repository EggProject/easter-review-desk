import { Search, X } from "lucide-react"
import {
  useInboxFilter,
  type InboxFilter,
} from "@/components/inbox-filter-context"
import { Badge } from "@/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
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
import { kindLabel } from "@/lib/review-logic"
import type { ReviewKind } from "@/lib/types"

const kinds: ReviewKind[] = [
  "before-after",
  "spec-vs-result",
  "reference-vs-ours",
  "single",
  "variants",
  "text",
  "video",
  "batch",
  "html",
]
const orders: { value: InboxFilter["order"]; label: string }[] = [
  { value: "oldest", label: "Legrégebb óta vár" },
  { value: "newest", label: "Legújabb" },
]

function InboxFilterChips() {
  const { state } = useDesk()
  const { filter, setFilter } = useInboxFilter()
  const { issueKey, sessionId } = filter
  if (!issueKey && !sessionId) return null

  return (
    <div className="flex flex-wrap gap-2">
      {issueKey && (
        <Badge variant="outline" className="h-auto">
          {issueKey}
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Issue-szűrő törlése"
            onClick={() => setFilter({ issueKey: undefined })}
          >
            <X data-icon="inline-end" />
          </Button>
        </Badge>
      )}
      {sessionId && (
        <Badge variant="outline" className="h-auto">
          {state.sessions.find((session) => session.id === sessionId)?.name ??
            sessionId}
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Sessionszűrő törlése"
            onClick={() => setFilter({ sessionId: undefined })}
          >
            <X data-icon="inline-end" />
          </Button>
        </Badge>
      )}
    </div>
  )
}

function InboxKinds() {
  const { filter, setFilter } = useInboxFilter()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        Fajta
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuGroup>
          {kinds.map((kind) => (
            <DropdownMenuCheckboxItem
              key={kind}
              checked={filter.kinds.includes(kind)}
              onCheckedChange={(checked) =>
                setFilter({
                  kinds: checked
                    ? [...filter.kinds, kind]
                    : filter.kinds.filter((value) => value !== kind),
                })
              }
            >
              {kindLabel(kind)}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function InboxToggles() {
  const { filter, setFilter } = useInboxFilter()
  return (
    <div className="flex flex-wrap gap-2">
      <ToggleGroup
        aria-label="Kire vár"
        size="sm"
        variant="outline"
        spacing={0}
        value={[filter.scope]}
        onValueChange={([scope]) => {
          if (
            scope === "waiting-user" ||
            scope === "waiting-agent" ||
            scope === "all"
          )
            setFilter({ scope })
        }}
      >
        <ToggleGroupItem value="waiting-user">Rád vár</ToggleGroupItem>
        <ToggleGroupItem value="waiting-agent">Az agentre vár</ToggleGroupItem>
        <ToggleGroupItem value="all">Mind</ToggleGroupItem>
      </ToggleGroup>
      <ToggleGroup
        aria-label="Csoportosítás"
        size="sm"
        variant="outline"
        spacing={0}
        value={[filter.groupBy]}
        onValueChange={([groupBy]) => {
          if (
            groupBy === "issue" ||
            groupBy === "session" ||
            groupBy === "kind" ||
            groupBy === "none"
          )
            setFilter({ groupBy })
        }}
      >
        <ToggleGroupItem value="issue">Issue</ToggleGroupItem>
        <ToggleGroupItem value="session">Session</ToggleGroupItem>
        <ToggleGroupItem value="kind">Fajta</ToggleGroupItem>
        <ToggleGroupItem value="none">Nincs</ToggleGroupItem>
      </ToggleGroup>
    </div>
  )
}

export function InboxToolbar() {
  const { filter, setFilter } = useInboxFilter()
  return (
    <div className="flex flex-col gap-2">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="inbox-query" className="sr-only">
            Keresés a várakozók között
          </FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              id="inbox-query"
              type="search"
              placeholder="Keresés a tételek között"
              value={filter.query}
              onChange={(event) => setFilter({ query: event.target.value })}
            />
          </InputGroup>
        </Field>
      </FieldGroup>
      <InboxToggles />
      <div className="flex flex-wrap gap-2">
        <InboxKinds />
        <Select
          items={orders}
          value={filter.order}
          onValueChange={(order) => {
            if (order) setFilter({ order })
          }}
        >
          <SelectTrigger aria-label="Rendezés">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {orders.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      <InboxFilterChips />
    </div>
  )
}
