import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useId } from "react"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import { Item, ItemGroup } from "@/components/ui/item"
import { markColorClasses, markerColor } from "@easter-review-desk/review-state/lib/mark-colors"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import {
  DeleteMarkButton,
  EditMarkButton,
  MarkEditor,
  useMarkEditing,
} from "./mark-editor"

function MarkRow({
  marker,
  label,
  selected,
  onSelect,
  edit,
}: {
  marker: Marker
  label?: string
  selected: boolean
  onSelect: () => void
  edit?: { reviewId: string; disabled: boolean; open: () => void }
}) {
  const { t } = useTranslation("web")
  return (
    <div role="listitem" className="flex items-start gap-2">
      <Item
        render={
          <button
            type="button"
            aria-current={selected || undefined}
            onClick={onSelect}
          />
        }
        className="min-w-0 flex-1 items-start text-left"
        size="sm"
        variant={selected ? "muted" : "outline"}
      >
        <Badge className={markColorClasses[markerColor(marker)].badge}>
          {marker.n}
        </Badge>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span>
            {marker.author === "agent" ? t("author.agent") : t("author.user")}
            {label && <> · {label}</>}
          </span>
          <span className="wrap-anywhere">{marker.note}</span>
        </span>
      </Item>
      {edit && marker.author === "user" && (
        <>
          <EditMarkButton
            marker={marker}
            disabled={edit.disabled}
            onEdit={edit.open}
          />
          <DeleteMarkButton
            reviewId={edit.reviewId}
            marker={marker}
            disabled={edit.disabled}
          />
        </>
      )}
    </div>
  )
}

export function PictureMarkList({
  rows,
  selectedId,
  onSelect,
  emptyText,
  editReviewId,
  editing,
}: {
  rows: { marker: Marker; label?: string }[]
  selectedId?: string
  onSelect: (id: string) => void
  emptyText: string
  /** The review whose marks the person may rewrite here. Left out where they cannot. */
  editReviewId?: string
  /** Given by a parent that outlives the list. Left out, the list keeps it itself. */
  editing?: ReturnType<typeof useMarkEditing>
}) {
  const { t } = useTranslation("web")
  const headingId = useId()
  const own = useMarkEditing()
  const { editingId, setEditingId } = editing ?? own

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId}>{t("editors.mark.title")}</h2>
      {rows.length ? (
        <ItemGroup aria-labelledby={headingId}>
          {rows.map(({ marker, label }) =>
            editReviewId && editingId === marker.id ? (
              <div role="listitem" key={marker.id}>
                <MarkEditor
                  reviewId={editReviewId}
                  marker={marker}
                  look="color-and-shape"
                  onClose={() => {
                    setEditingId(undefined)
                  }}
                />
              </div>
            ) : (
              <MarkRow
                key={marker.id}
                marker={marker}
                label={label}
                selected={selectedId === marker.id}
                onSelect={() => {
                  onSelect(marker.id)
                }}
                edit={
                  editReviewId
                    ? {
                        reviewId: editReviewId,
                        disabled: editingId !== undefined,
                        open: () => {
                          setEditingId(marker.id)
                        },
                      }
                    : undefined
                }
              />
            )
          )}
        </ItemGroup>
      ) : (
        <Empty className="items-start p-0 text-left">
          <EmptyDescription>{emptyText}</EmptyDescription>
        </Empty>
      )}
    </section>
  )
}
