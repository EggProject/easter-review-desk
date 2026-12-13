import { useId } from "react"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import { Item, ItemGroup } from "@/components/ui/item"
import { markColorClasses, markerColor } from "@/lib/mark-colors"
import type { Marker } from "@/lib/types"

function MarkRow({
  marker,
  label,
  selected,
  onSelect,
}: {
  marker: Marker
  label?: string
  selected: boolean
  onSelect(): void
}) {
  return (
    <div role="listitem">
      <Item
        render={
          <button
            type="button"
            aria-current={selected || undefined}
            onClick={onSelect}
          />
        }
        className="items-start text-left"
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
        </span>
      </Item>
    </div>
  )
}

export function PictureMarkList({
  rows,
  selectedId,
  onSelect,
  emptyText,
}: {
  rows: { marker: Marker; label?: string }[]
  selectedId?: string
  onSelect(id: string): void
  emptyText: string
}) {
  const headingId = useId()

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId}>Jelölések</h2>
      {rows.length ? (
        <ItemGroup aria-labelledby={headingId}>
          {rows.map(({ marker, label }) => (
            <MarkRow
              key={marker.id}
              marker={marker}
              label={label}
              selected={selectedId === marker.id}
              onSelect={() => onSelect(marker.id)}
            />
          ))}
        </ItemGroup>
      ) : (
        <Empty className="items-start p-0 text-left">
          <EmptyDescription>{emptyText}</EmptyDescription>
        </Empty>
      )}
    </section>
  )
}
