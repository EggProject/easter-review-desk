import { useLeaveGuard } from "@/components/review/leave-guard"
import { useCallback, useEffect, useState } from "react"
import { useDesk } from "@/lib/desk-context"
import { searchAll, sortReviews } from "@/lib/review-logic"
import type { Screen } from "@/lib/types"
import {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "@/components/ui/command"
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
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
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault()
        changeOpen(!open)
      }
    }
    window.addEventListener("keydown", handle)
    return () => window.removeEventListener("keydown", handle)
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
      onOpenChange={changeOpen}
      title="Keresés"
      description="Keress tételek és döntések között, vagy ugorj egy képernyőre."
    >
      <Command shouldFilter={false}>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder="Keresés..."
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
  const results = searchAll(state, query)
  const waiting = sortReviews(
    state.reviews.filter((review) => review.status === "waiting-user"),
    "oldest"
  )
  const reviews = searching ? results.reviews : waiting
  return (
    <CommandList>
      {searching &&
        results.reviews.length === 0 &&
        results.decisions.length === 0 && (
          <CommandEmpty>Nincs találat.</CommandEmpty>
        )}
      {reviews.length > 0 && (
        <CommandGroup heading={searching ? "Tételek" : "Rád vár"}>
          {reviews.map((review) => (
            <CommandItem
              key={review.id}
              value={review.id}
              onSelect={() => choose({ name: "review", reviewId: review.id })}
            >
              {review.title}
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {searching && results.decisions.length > 0 && (
        <CommandGroup heading="Döntések">
          {results.decisions.map((decision) => (
            <CommandItem
              key={decision.id}
              value={decision.id}
              onSelect={() => choose({ name: "decisions" })}
            >
              {decision.id} {decision.optionLabel} {decision.reviewTitle}
            </CommandItem>
          ))}
        </CommandGroup>
      )}
      {!searching && (
        <CommandGroup heading="Ugrás">
          <CommandItem value="inbox" onSelect={() => choose({ name: "inbox" })}>
            Várakozók
          </CommandItem>
          <CommandItem
            value="decisions"
            onSelect={() => choose({ name: "decisions" })}
          >
            Döntések
          </CommandItem>
          <CommandItem
            value="submissions"
            onSelect={() => choose({ name: "submissions" })}
          >
            Beküldések
          </CommandItem>
        </CommandGroup>
      )}
    </CommandList>
  )
}
