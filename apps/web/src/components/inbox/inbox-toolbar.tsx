import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { type RefObject } from "react"
import { Search, X } from "lucide-react"
import { useInboxFilter } from "@easter-review-desk/review-state/components/inbox-filter-context"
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { kindLabel } from "@easter-review-desk/review-state/lib/review-logic"
import type { ReviewKind } from "@easter-review-desk/review-state/lib/types"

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

function InboxFilterChips({
  searchRef,
}: {
  searchRef: RefObject<HTMLInputElement | null>
}) {
  const { t } = useTranslation("web")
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
            aria-label={t("navigation.list.clearIssue")}
            onClick={() => {
              setFilter({ issueKey: undefined })
              searchRef.current?.focus()
            }}
          >
            <X data-icon="inline-end" />
          </Button>
        </Badge>
      )}
      {sessionId && (
        <Badge variant="outline" className="h-auto">
          {sessionId}
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t("navigation.list.clearSession")}
            onClick={() => {
              setFilter({ sessionId: undefined })
              searchRef.current?.focus()
            }}
          >
            <X data-icon="inline-end" />
          </Button>
        </Badge>
      )}
    </div>
  )
}

function InboxKinds() {
  const { t } = useTranslation("web")
  const { filter, setFilter } = useInboxFilter()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        {t("navigation.list.kind")}
      </DropdownMenuTrigger>
      <DropdownMenuContent {...config.popup}>
        <DropdownMenuGroup>
          {kinds.map((kind) => (
            <DropdownMenuCheckboxItem
              key={kind}
              checked={filter.kinds.includes(kind)}
              onCheckedChange={(checked) => {
                setFilter({
                  kinds: checked
                    ? [...filter.kinds, kind]
                    : filter.kinds.filter((value) => value !== kind),
                })
              }}
            >
              {kindLabel(kind, t)}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function InboxToggles() {
  const { t } = useTranslation("web")
  const { filter, setFilter } = useInboxFilter()
  return (
    <div className="flex flex-wrap gap-2">
      <ToggleGroup
        aria-label={t("navigation.list.waitingFor")}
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
        <ToggleGroupItem value={"waiting-user" satisfies typeof filter.scope}>{t("navigation.status.user")}</ToggleGroupItem>
        <ToggleGroupItem value={"waiting-agent" satisfies typeof filter.scope}>{t("navigation.status.agent")}</ToggleGroupItem>
        <ToggleGroupItem value={"all" satisfies typeof filter.scope}>{t("navigation.all")}</ToggleGroupItem>
      </ToggleGroup>
      <ToggleGroup
        aria-label={t("navigation.list.group")}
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
        <ToggleGroupItem value={"issue" satisfies typeof filter.groupBy}>{t("navigation.issue")}</ToggleGroupItem>
        <ToggleGroupItem value={"session" satisfies typeof filter.groupBy}>{t("navigation.session")}</ToggleGroupItem>
        <ToggleGroupItem value={"kind" satisfies typeof filter.groupBy}>{t("navigation.list.kind")}</ToggleGroupItem>
        <ToggleGroupItem value={"none" satisfies typeof filter.groupBy}>{t("navigation.list.none")}</ToggleGroupItem>
      </ToggleGroup>
    </div>
  )
}

export function InboxToolbar({
  searchRef,
}: {
  searchRef: RefObject<HTMLInputElement | null>
}) {
  const { t } = useTranslation("web")
  const { filter, setFilter } = useInboxFilter()
  return (
    <div className="flex flex-col gap-2">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="inbox-query" className="sr-only">
            {t("navigation.list.search")}
          </FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              ref={searchRef}
              id="inbox-query"
              type="search"
              placeholder={t("navigation.list.placeholder")}
              value={filter.query}
              onChange={(event) => {
                setFilter({ query: event.target.value })
              }}
            />
          </InputGroup>
        </Field>
      </FieldGroup>
      <InboxToggles />
      <div className="flex flex-wrap gap-2">
        <InboxKinds />
        <ToggleGroup
          aria-label={t("navigation.list.sort")}
          variant="outline"
          value={[filter.order]}
          onValueChange={([order]) => {
            if (order === "oldest" || order === "newest") setFilter({ order })
          }}
        >
          <ToggleGroupItem value={"oldest" satisfies typeof filter.order}>{t("navigation.list.oldest")}</ToggleGroupItem>
          <ToggleGroupItem value={"newest" satisfies typeof filter.order}>{t("navigation.list.newest")}</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <InboxFilterChips searchRef={searchRef} />
    </div>
  )
}
