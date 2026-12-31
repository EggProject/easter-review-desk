import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { useState, type ReactNode } from "react"
import { useLeaveGuard } from "@easter-review-desk/review-state/components/review/leave-guard"
import { InboxList } from "@/components/inbox/inbox-list"
import { InboxPreview } from "@/components/inbox/inbox-preview"
import { useInboxFilter } from "@easter-review-desk/review-state/components/inbox-filter-context"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import { useWideLayout } from "@easter-review-desk/review-state/hooks/use-min-width"
import { useScreenKeys } from "@easter-review-desk/desk-navigation/hooks/use-screen-keys"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { inboxGroups } from "@easter-review-desk/review-state/lib/review-logic"

export function InboxScreen() {
  const { t } = useTranslation("web")
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const { filter } = useInboxFilter()
  const wide = useWideLayout()
  const [selectedId, setSelectedId] = useState<string>()
  const groups = inboxGroups(state, filter, t)
  const ordered = groups.flatMap((group) => group.reviews)
  const selected =
    ordered.find((review) => review.id === selectedId) ?? ordered[0]
  if (selected?.id !== selectedId) setSelectedId(selected?.id)

  function open(reviewId: string) {
    openScreen({ name: "review", reviewId })
  }

  function move(step: number) {
    const index = ordered.findIndex((review) => review.id === selected?.id)
    const target = ordered[index + step]
    if (!target) return
    setSelectedId(target.id)
    const row = document.getElementById(`inbox-row-${target.id}`)
    row?.focus()
    row?.scrollIntoView({ block: "nearest" })
  }

  const next = () => {
    move(1)
  }
  const previous = () => {
    move(-1)
  }

  useScreenKeys(
    selected
      ? {
          j: next,
          ArrowDown: next,
          k: previous,
          ArrowUp: previous,
          Enter: () => {
            open(selected.id)
          },
        }
      : {}
  )

  const list = (
    <InboxList
      groups={groups}
      selectedId={selected?.id}
      onFocusRow={setSelectedId}
      onSelect={(id) => {
        if (wide) setSelectedId(id)
        else open(id)
      }}
      onOpen={open}
    />
  )

  if (!wide) return list
  return (
    <InboxSplit
      list={list}
      preview={
        selected && (
          <InboxPreview
            review={selected}
            onOpen={() => {
              open(selected.id)
            }}
          />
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
  const { t } = useTranslation("web")
  return (
    <div className="h-[calc(100dvh-3.5rem)] min-w-0">
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel defaultSize={`${String(config.inbox.firstPct)}%`} minSize={`${String(config.inbox.minPct)}%`}>
          {list}
        </ResizablePanel>
        <ResizableHandle
          withHandle
          aria-label={t("inbox.resize")}
        />
        <ResizablePanel defaultSize={`${String(100 - config.inbox.firstPct)}%`} minSize={`${String(config.inbox.minPct)}%`}>
          {preview}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}
