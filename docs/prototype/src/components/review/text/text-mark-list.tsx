import { useId } from "react"
import { Badge } from "@/components/ui/badge"
import { Item, ItemGroup } from "@/components/ui/item"
import {
  DeleteMarkButton,
  EditMarkButton,
  MarkEditor,
  useMarkEditing,
} from "@/components/review/marks/mark-editor"
import type { TextReview } from "@/lib/types"

export function TextMarkList({
  review,
  selectedId,
  onSelect,
}: {
  review: TextReview
  selectedId?: string
  onSelect(id: string): void
}) {
  const headingId = useId()
  const { editingId, setEditingId } = useMarkEditing()
  const editable = review.status === "waiting-user"
  const marks = review.markers
    .filter((mark) => mark.passage)
    .sort((a, b) => a.n - b.n)
  if (!marks.length) return null
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId}>Jelölések</h2>
      <ItemGroup aria-labelledby={headingId}>
        {marks.map((mark) =>
          editingId === mark.id ? (
            <div role="listitem" key={mark.id}>
              <MarkEditor
                reviewId={review.id}
                marker={mark}
                onClose={() => setEditingId(undefined)}
              />
            </div>
          ) : (
            <div
              role="listitem"
              key={mark.id}
              className="flex items-start gap-2"
            >
              <Item
                render={
                  <button
                    type="button"
                    aria-current={selectedId === mark.id || undefined}
                    onClick={() => onSelect(mark.id)}
                  />
                }
                className="min-w-0 flex-1 items-start text-left"
                size="sm"
                variant={selectedId === mark.id ? "muted" : "outline"}
              >
                <Badge
                  variant={mark.author === "agent" ? "default" : "secondary"}
                >
                  {mark.n}
                </Badge>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span>
                    {mark.author === "agent" ? "Agent" : "Te"} ·{" "}
                    {review[mark.passage!.side].label}
                  </span>
                  <span className="wrap-anywhere">„{mark.passage!.quote}”</span>
                  <span className="wrap-anywhere">{mark.note}</span>
                </span>
              </Item>
              {editable && mark.author === "user" && (
                <>
                  <EditMarkButton
                    marker={mark}
                    disabled={editingId !== undefined}
                    onEdit={() => setEditingId(mark.id)}
                  />
                  <DeleteMarkButton
                    reviewId={review.id}
                    marker={mark}
                    disabled={editingId !== undefined}
                  />
                </>
              )}
            </div>
          )
        )}
      </ItemGroup>
    </section>
  )
}
