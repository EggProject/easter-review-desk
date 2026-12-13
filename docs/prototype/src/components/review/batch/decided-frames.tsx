import { useId } from "react"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import { Item, ItemGroup } from "@/components/ui/item"
import { decidedFrames } from "@/lib/batch-view"
import type { BatchReview, Frame } from "@/lib/types"
import { Verdict } from "./batch-parts"

export function DecidedFrames({
  review,
  selectedId,
  selectionDisabled,
  onSelect,
}: {
  review: BatchReview
  selectedId?: string
  selectionDisabled: boolean
  onSelect(frame: Frame): void
}) {
  const headingId = useId()
  const decided = decidedFrames(review)
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId}>Átnézett képek ({decided.length})</h2>
      {decided.length ? (
        <ItemGroup role="list" aria-labelledby={headingId}>
          {decided.map((frame) => (
            <div role="listitem" key={frame.id}>
              <Item
                render={
                  <button
                    type="button"
                    aria-current={selectedId === frame.id || undefined}
                    aria-disabled={selectionDisabled || undefined}
                    onClick={() => onSelect(frame)}
                  />
                }
                className="items-start text-left aria-disabled:opacity-50"
                size="sm"
                variant={selectedId === frame.id ? "muted" : "outline"}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span>{frame.page}</span>
                  <span>{frame.shot.width} px</span>
                  <Verdict frame={frame} />
                  {frame.note && (
                    <span className="wrap-anywhere">{frame.note}</span>
                  )}
                </span>
              </Item>
            </div>
          ))}
        </ItemGroup>
      ) : (
        <Empty className="items-start p-0 text-left">
          <EmptyDescription>Még nincs átnézett kép.</EmptyDescription>
        </Empty>
      )}
    </section>
  )
}
