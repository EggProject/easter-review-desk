import { useState, type ReactNode } from "react"
import { InboxList } from "@/components/inbox/inbox-list"
import { InboxPreview } from "@/components/inbox/inbox-preview"
import {
  useInboxFilter,
  type InboxFilter,
} from "@/components/inbox-filter-context"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import { useMinWidth } from "@/hooks/use-min-width"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import { useDesk } from "@/lib/desk-context"
import { filterReviews, groupReviews, sortReviews } from "@/lib/review-logic"
import type { DeskState } from "@/lib/types"

function inboxGroups(state: DeskState, filter: InboxFilter) {
  const rows = filterReviews(state.reviews, {
    ...filter,
    statuses: filter.scope === "all" ? undefined : [filter.scope],
  })
  return groupReviews(sortReviews(rows, filter.order), filter.groupBy, state)
}

export function InboxScreen() {
  const { state, dispatch } = useDesk()
  const { filter } = useInboxFilter()
  const wide = useMinWidth(900)
  const [selectedId, setSelectedId] = useState<string>()
  const groups = inboxGroups(state, filter)
  const ordered = groups.flatMap((group) => group.reviews)
  const selected =
    ordered.find((review) => review.id === selectedId) ?? ordered[0]

  function open(reviewId: string) {
    dispatch({ type: "open-screen", screen: { name: "review", reviewId } })
  }

  function move(step: number) {
    const index = ordered.findIndex((review) => review.id === selected?.id)
    const target = ordered[index + step]
    if (!target) return
    setSelectedId(target.id)
    document
      .getElementById(`inbox-row-${target.id}`)
      ?.scrollIntoView({ block: "nearest" })
  }

  useScreenKeys(
    selected
      ? {
          j: () => move(1),
          ArrowDown: () => move(1),
          k: () => move(-1),
          ArrowUp: () => move(-1),
          Enter: () => open(selected.id),
        }
      : {}
  )

  const list = (
    <InboxList
      groups={groups}
      selectedId={selected?.id}
      onFocusRow={setSelectedId}
      onSelect={(id) => (wide ? setSelectedId(id) : open(id))}
      onOpen={open}
    />
  )

  if (!wide) return list
  return (
    <InboxSplit
      list={list}
      preview={
        selected && (
          <InboxPreview review={selected} onOpen={() => open(selected.id)} />
        )
      }
    />
  )
}

function InboxSplit({
  list,
  preview,
}: {
  list: ReactNode
  preview: ReactNode
}) {
  return (
    <div className="h-[calc(100dvh-3.5rem)] min-w-0">
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel defaultSize="42%" minSize="28%">
          {list}
        </ResizablePanel>
        <ResizableHandle
          withHandle
          aria-label="A lista és az előnézet méretezése"
        />
        <ResizablePanel defaultSize="58%" minSize="28%">
          {preview}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}
