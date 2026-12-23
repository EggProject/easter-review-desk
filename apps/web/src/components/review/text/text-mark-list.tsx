import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useId } from "react"
import type { Marker } from "@easter-review-desk/contract/domain/mark"
import {
  DeleteMarkButton,
  EditMarkButton,
  MarkEditor,
  useMarkEditing,
} from "@/components/review/marks/mark-editor"
import { Badge } from "@/components/ui/badge"
import { Item, ItemGroup } from "@/components/ui/item"
import { passageMarks, type TextReview } from "./text-review"

export function TextMarkList({
  review,
  marks,
  selectedId,
  onSelect,
}: {
  review: TextReview
  marks: readonly Marker[]
  selectedId?: string
  onSelect: (id: string) => void
}) {
  const { t } = useTranslation("web")
  const headingId = useId()
  const { editingId, setEditingId } = useMarkEditing()
  const editable = review.status === "waiting-user"
  const rows = passageMarks(marks)
  if (!rows.length) return null
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId}>{t("editors.mark.title")}</h2>
      <ItemGroup aria-labelledby={headingId}>
        {rows.map((mark) =>
          editingId === mark.id ? (
            <div role="listitem" key={mark.id}>
              <MarkEditor
                reviewId={review.id}
                marker={mark}
                onClose={() => {
                  setEditingId(undefined)
                }}
              />
            </div>
          ) : (
            <div role="listitem" key={mark.id} className="flex items-start gap-2">
              <Item
                data-testid="text-mark-row"
                data-mark-id={mark.id}
                data-mark-number={mark.n}
                data-passage-start={mark.passage.start}
                data-passage-end={mark.passage.end}
                data-passage-quote={mark.passage.quote}
                render={
                  <button
                    type="button"
                    aria-current={selectedId === mark.id || undefined}
                    onClick={() => {
                      onSelect(mark.id)
                    }}
                  />
                }
                className="min-w-0 flex-1 items-start text-left"
                size="sm"
                variant={selectedId === mark.id ? "muted" : "outline"}
              >
                <Badge variant={mark.author === "agent" ? "default" : "secondary"}>
                  {mark.n}
                </Badge>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span>
                    {mark.author === "agent" ? t("author.agent") : t("author.user")} ·{" "}
                    {review[mark.passage.side].label}
                  </span>
                  <span className="wrap-anywhere">„{mark.passage.quote}”</span>
                  <span className="wrap-anywhere">{mark.note}</span>
                </span>
              </Item>
              {editable && mark.author === "user" && (
                <>
                  <EditMarkButton
                    marker={mark}
                    disabled={editingId !== undefined}
                    onEdit={() => {
                      setEditingId(mark.id)
                    }}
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
