import { useId } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import { Item, ItemGroup } from "@/components/ui/item"
import { ScrollArea } from "@/components/ui/scroll-area"
import { markColorClasses, markerColor } from "@/lib/mark-colors"
import {
  DeleteMarkButton,
  EditMarkButton,
  MarkEditor,
  useMarkEditing,
} from "@/components/review/marks/mark-editor"
import { sameWidth } from "@/lib/html-marks"
import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { HtmlPane } from "@easter-review-desk-mcp/contract/domain/media"
import type { HtmlFrameStatus } from "./use-html-frame"
import { HtmlMarkPicture } from "./html-mark-picture"

function MarkPicture({ marker, disabled }: { marker: Marker; disabled: boolean }) {
  const { picture, n } = marker
  if (!picture) return null
  return (
    <Dialog>
      <DialogTrigger render={<Button type="button" variant="outline" />} disabled={disabled}
        aria-label={`${String(n)}. jelölés képe`}>
        Kép
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] p-0 sm:max-w-3xl" showCloseButton={false}>
        <ScrollArea className="max-h-[inherit] min-w-0 *:data-[slot=scroll-area-viewport]:max-h-[inherit]">
          <div className="grid gap-4 p-4">
            <DialogHeader className="flex-row items-center justify-between gap-3">
              <DialogTitle>{n}. jelölés képe</DialogTitle>
              <DialogClose render={<Button variant="outline" />}>Bezárás</DialogClose>
            </DialogHeader>
            <HtmlMarkPicture picture={picture} color={markerColor(marker)} />
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}

export type HtmlMarkRow = {
  pane: HtmlPane
  marker: Marker
  status: HtmlFrameStatus["viewport"]
}

function MarkRow({ row: { pane, marker, status }, paired, selected, disabled, pictureDisabled, onSelect, edit }: {
  row: HtmlMarkRow
  paired: boolean
  selected: boolean
  disabled: boolean
  pictureDisabled: boolean
  onSelect: () => void
  edit?: { reviewId: string; disabled: boolean; open: () => void }
}) {
  return (
    <div role="listitem" data-html-mark-side={pane.id} className="flex items-start gap-2">
      <Item
        render={<button type="button" aria-current={selected || undefined}
          disabled={disabled} className="disabled:opacity-50" onClick={onSelect} />}
        className="min-w-0 flex-1 items-start text-left"
        size="sm"
        variant={selected ? "muted" : "outline"}
      >
        <Badge className={markColorClasses[markerColor(marker)].badge}>{marker.n}</Badge>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span>{marker.author === "agent" ? "Agent" : "Te"}{paired && ` · ${pane.label}`}</span>
          <span className="wrap-anywhere">{marker.note}</span>
          {marker.anchor?.text && (
            <span className="wrap-anywhere text-muted-foreground">{marker.anchor.text}</span>
          )}
          {status && marker.width !== undefined && !sameWidth(marker.width, status.width) && (
            <span className="text-muted-foreground">{marker.width} px szélességen készült</span>
          )}
          {status && !status.found.includes(marker.id) && <Badge variant="outline">Most nem látszik</Badge>}
        </span>
      </Item>
      {edit && marker.author === "user" && (
        <>
          <EditMarkButton marker={marker} disabled={edit.disabled} onEdit={edit.open} />
          <DeleteMarkButton reviewId={edit.reviewId} marker={marker} disabled={edit.disabled} />
        </>
      )}
      <MarkPicture marker={marker} disabled={pictureDisabled} />
    </div>
  )
}

export function HtmlMarkList({
  rows, paired, selectedId, selectionDisabled, pictureDisabled, onSelect, editReviewId,
}: {
  rows: readonly HtmlMarkRow[]
  paired: boolean
  selectedId: string | undefined
  selectionDisabled: (marker: Marker) => boolean
  pictureDisabled: boolean
  onSelect: (sideId: HtmlPane["id"], marker: Marker) => void
  /** The review whose marks the person may rewrite here. Left out where they cannot. */
  editReviewId?: string
}) {
  const headingId = useId()
  const { editingId, setEditingId } = useMarkEditing()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId}>Jelölések</h2>
      {rows.length ? (
        <ItemGroup aria-labelledby={headingId}>
          {rows.map((row) => editReviewId && editingId === row.marker.id ? (
            <div role="listitem" key={row.marker.id}>
              <MarkEditor reviewId={editReviewId} marker={row.marker} look="color"
                onClose={() => { setEditingId(undefined) }} />
            </div>
          ) : (
            <MarkRow
              key={row.marker.id}
              row={row}
              paired={paired}
              selected={selectedId === row.marker.id}
              disabled={selectionDisabled(row.marker)}
              pictureDisabled={pictureDisabled}
              onSelect={() => { onSelect(row.pane.id, row.marker) }}
              edit={editReviewId ? {
                reviewId: editReviewId,
                disabled: editingId !== undefined,
                open: () => { setEditingId(row.marker.id) },
              } : undefined}
            />
          ))}
        </ItemGroup>
      ) : (
        <Empty className="items-start p-0 text-left"><EmptyDescription>Nincs jelölés</EmptyDescription></Empty>
      )}
    </section>
  )
}
