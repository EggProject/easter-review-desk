import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { decisionLabel } from "@easter-review-desk/review-state/lib/decision-labels"
import { config } from "@easter-review-desk/review-state/config"
import { useCallback, useEffect, useState } from "react"
import { useLeaveGuard } from "@easter-review-desk/review-state/components/review/leave-guard"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { sortReviews } from "@easter-review-desk/review-state/lib/review-logic"
import { searchAll } from "@easter-review-desk/desk-navigation/lib/search/search-all"
import type { Screen } from "@easter-review-desk/review-state/lib/types"

export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation("web")
  const { openScreen } = useLeaveGuard()
  const [query, setQuery] = useState("")
  const changeOpen = useCallback(
    (value: boolean) => {
      if (!value) setQuery("")
      onOpenChange(value)
    },
    [onOpenChange]
  )
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        event.key.toLowerCase() === config.keys.palette
      ) {
        event.preventDefault()
        changeOpen(!open)
      }
    }
    window.addEventListener("keydown", handle)
    return () => {
      window.removeEventListener("keydown", handle)
    }
  }, [open, changeOpen])
  function choose(screen: Screen) {
    openScreen(screen, () => {
      setQuery("")
      onOpenChange(false)
    })
  }
  return (
    <CommandDialog
      open={open}
      onOpenChange={(value, details) => {
        // In the search field Escape leaves the text and the screen as they are, like in every other search field.
        if (details.reason === "escape-key") details.cancel()
        else changeOpen(value)
      }}
      title={t("navigation.search")}
      description={t("navigation.palette.description")}
    >
      <Command shouldFilter={false}>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder={t("navigation.palette.placeholder")}
        />
        <PaletteResults query={query} choose={choose} />
      </Command>
    </CommandDialog>
  )
}

function PaletteResults({
  query,
  choose,
}: {
  query: string
  choose: (screen: Screen) => void
}) {
  const { state } = useDesk()
  const searching = query.trim().length > 0
  const { t } = useTranslation("web")
  const destinations: { screen: Screen; label: string }[] = [
    { screen: { name: "inbox" }, label: t("navigation.inbox") },
    { screen: { name: "decisions" }, label: t("navigation.decisions") },
    { screen: { name: "submissions" }, label: t("navigation.submissions") },
  ]
  const results = searchAll(state, query, t)
  const waiting = sortReviews(
    state.reviews.filter((review) => review.status === "waiting-user"),
    "oldest"
  )
  const reviews = searching ? results.reviews : waiting
  return (
    // A press on a result keeps the focus in the search field, so that the leave question gives it back there.
    <CommandList
      onMouseDown={(event) => {
        event.preventDefault()
      }}
    >
      {searching &&
        results.reviews.length === 0 &&
        results.decisions.length === 0 && (
          <CommandEmpty>{t("navigation.palette.empty")}</CommandEmpty>
        )}
      {reviews.length > 0 && (
        <CommandGroup heading={searching ? t("navigation.palette.items") : t("navigation.status.user")}>
          {reviews.map((review) => (
            <CommandItem
              key={review.id}
              value={review.id}
              onSelect={() => {
                choose({ name: "review", reviewId: review.id })
              }}
            >
              {review.title}
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {searching && results.decisions.length > 0 && (
        <CommandGroup heading={t("navigation.decisions")}>
          {results.decisions.map((decision) => (
            <CommandItem
              key={decision.id}
              value={decision.id}
              onSelect={() => {
                choose({ name: "decisions" })
              }}
            >
              {decision.id} {decisionLabel(decision, t)} {decision.reviewTitle}
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {!searching && (
        <CommandGroup heading={t("navigation.palette.jump")}>
          {destinations.map(({ screen, label }) => (
            <CommandItem key={screen.name} value={screen.name} onSelect={() => { choose(screen) }}>
              {label}
            </CommandItem>
          ))}
        </CommandGroup>
      )}
    </CommandList>
  )
}
