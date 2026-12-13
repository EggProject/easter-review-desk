import { useId } from "react"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import { Item, ItemGroup } from "@/components/ui/item"
import { sameWidth } from "@/lib/html-marks"
import { markColorClasses, markerColor } from "@/lib/mark-colors"
import {
  DeleteMarkButton,
  EditMarkButton,
  MarkEditor,
  useMarkEditing,
} from "@/components/review/marks/mark-editor"
import type { Marker } from "@/lib/types"
import { HtmlMarkPicture } from "./html-mark-picture"
import type { HtmlMarkPane, useHtmlMarks } from "./use-html-marks"

type Status = ReturnType<typeof useHtmlMarks>["statuses"][string]

type MarkRowProps = {
  marker: Marker
  label?: string
  status: Status
  selected: boolean
  disabled: boolean
  pictureDisabled: boolean
  onSelect(): void
  edit?: { reviewId: string; disabled: boolean; open(): void }
}

function MarkRow(props: MarkRowProps) {
  const { marker, label, status, selected, disabled, onSelect } = props
  return (
    <div role="listitem" className="flex items-start gap-2">
      <Item
        render={
          <button
            type="button"
            aria-current={selected || undefined}
            disabled={disabled}
            onClick={onSelect}
            className="disabled:opacity-50"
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
            {marker.author === "agent" ? "Agent" : "Te"}
            {label && ` · ${label}`}
          </span>
          <span className="wrap-anywhere">{marker.note}</span>
          {marker.anchor?.text && (
            <span className="wrap-anywhere text-muted-foreground">
              {marker.anchor.text}
            </span>
          )}
          {status &&
            marker.width !== undefined &&
            !sameWidth(marker.width, status.width) && (
              <span className="text-muted-foreground">
                {marker.width} px szélességen készült
              </span>
            )}
          {status && !status.found.includes(marker.id) && (
            <Badge variant="outline">Most nem látszik</Badge>
          )}
        </span>
      </Item>
      {props.edit && marker.author === "user" && (
        <>
          <EditMarkButton
            marker={marker}
            disabled={props.edit.disabled}
            onEdit={props.edit.open}
          />
          <DeleteMarkButton
            reviewId={props.edit.reviewId}
            marker={marker}
            disabled={props.edit.disabled}
          />
        </>
      )}
      {marker.picture && (
        <HtmlMarkPicture
          color={markerColor(marker)}
          number={marker.n}
          picture={marker.picture}
          disabled={props.pictureDisabled}
        />
      )}
    </div>
  )
}

export function HtmlMarkList({
  panes,
  marks,
  editReviewId,
}: {
  panes: HtmlMarkPane[]
  marks: ReturnType<typeof useHtmlMarks>
  /** The review whose marks the person may rewrite here. Left out where they cannot. */
  editReviewId?: string
}) {
  const headingId = useId()
  const { editingId, setEditingId } = useMarkEditing()
  const rows = panes
    .flatMap((pane) => pane.marks.map((marker) => ({ pane, marker })))
    .sort((a, b) => a.marker.n - b.marker.n)

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId}>Jelölések</h2>
      {rows.length ? (
        <ItemGroup aria-labelledby={headingId}>
          {rows.map(({ pane, marker }) =>
            editReviewId && editingId === marker.id ? (
              <div role="listitem" key={marker.id}>
                <MarkEditor
                  reviewId={editReviewId}
                  marker={marker}
                  look="color"
                  onClose={() => setEditingId(undefined)}
                />
              </div>
            ) : (
              <MarkRow
                key={marker.id}
                marker={marker}
                label={panes.length === 2 ? pane.label : undefined}
                status={marks.statuses[pane.id]}
                selected={marks.selectedId === marker.id}
                disabled={marks.selectionDisabled(marker)}
                pictureDisabled={marks.draft.pending}
                onSelect={() => marks.select(pane.id, marker)}
                edit={
                  editReviewId
                    ? {
                        reviewId: editReviewId,
                        disabled: editingId !== undefined,
                        open: () => setEditingId(marker.id),
                      }
                    : undefined
                }
              />
            )
          )}
        </ItemGroup>
      ) : (
        <Empty className="items-start p-0 text-left">
          <EmptyDescription>Nincs jelölés</EmptyDescription>
        </Empty>
      )}
    </section>
  )
}
