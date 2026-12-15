import { useId } from "react"
import { cn } from "cn"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import { Item, ItemGroup } from "@/components/ui/item"
import { ScrollArea } from "@/components/ui/scroll-area"
import { markColorClasses, markerColor } from "@/lib/mark-colors"
import { sameWidth } from "@/lib/html-marks"
import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { HtmlPane } from "@easter-review-desk-mcp/contract/domain/media"
import type { HtmlFrameStatus } from "./use-html-frame"

function MarkPicture({ marker }: { marker: Marker }) {
  const { picture, n } = marker
  if (!picture) return null
  return (
    <Dialog>
      <DialogTrigger render={<Button type="button" variant="outline" />} aria-label={`${String(n)}. jelölés képe`}>
        Kép
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] p-0 sm:max-w-3xl" showCloseButton={false}>
        <ScrollArea className="max-h-[inherit] min-w-0 *:data-[slot=scroll-area-viewport]:max-h-[inherit]">
          <div className="grid gap-4 p-4">
            <DialogHeader className="flex-row items-center justify-between gap-3">
              <DialogTitle>{n}. jelölés képe</DialogTitle>
              <DialogClose render={<Button variant="outline" />}>Bezárás</DialogClose>
            </DialogHeader>
            <div className="relative min-h-max min-w-0 overflow-hidden">
              <img src={picture.src} width={picture.width} height={picture.height}
                className="block h-auto w-full" alt="A megjelölt HTML-oldal" />
              {picture.w > 0 && picture.h > 0 && (
                <div aria-hidden="true"
                  className={cn("pointer-events-none absolute border-2", markColorClasses[markerColor(marker)].border)}
                  style={{ left: `${String(picture.x * 100)}%`, top: `${String(picture.y * 100)}%`,
                    width: `${String(picture.w * 100)}%`, height: `${String(picture.h * 100)}%` }}
                />
              )}
            </div>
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

export function HtmlMarkList({
  rows, paired, selectedId, selectionDisabled, onSelect,
}: {
  rows: readonly HtmlMarkRow[]
  paired: boolean
  selectedId: string | undefined
  selectionDisabled: (marker: Marker) => boolean
  onSelect: (sideId: HtmlPane["id"], marker: Marker) => void
}) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId}>Jelölések</h2>
      {rows.length ? (
        <ItemGroup aria-labelledby={headingId}>
          {rows.map(({ pane, marker, status }) => (
            <div role="listitem" key={marker.id} data-html-mark-side={pane.id} className="flex items-start gap-2">
              <Item
                render={<button type="button" aria-current={selectedId === marker.id || undefined}
                  disabled={selectionDisabled(marker)} className="disabled:opacity-50"
                  onClick={() => { onSelect(pane.id, marker) }} />}
                className="min-w-0 flex-1 items-start text-left"
                size="sm"
                variant={selectedId === marker.id ? "muted" : "outline"}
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
              <MarkPicture marker={marker} />
            </div>
          ))}
        </ItemGroup>
      ) : (
        <Empty className="items-start p-0 text-left"><EmptyDescription>Nincs jelölés</EmptyDescription></Empty>
      )}
    </section>
  )
}
