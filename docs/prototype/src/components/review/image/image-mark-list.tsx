import { useId } from "react"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import { Item, ItemGroup } from "@/components/ui/item"
import type { Marker, Side } from "@/lib/types"
import type { useImageMarks } from "./use-image-marks"

function MarkRow({
  marker,
  label,
  selected,
  onSelect,
}: {
  marker: Marker
  label: string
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
        <Badge variant={marker.author === "agent" ? "default" : "secondary"}>
          {marker.n}
        </Badge>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span>
            {marker.author === "agent" ? "Agent" : "Te"} · {label}
          </span>
          <span className="wrap-anywhere">{marker.note}</span>
        </span>
      </Item>
    </div>
  )
}

export function ImageMarkList({
  sides,
  marks,
}: {
  sides: Side[]
  marks: Pick<
    ReturnType<typeof useImageMarks>,
    "bySide" | "select" | "selectedId"
  >
}) {
  const headingId = useId()
  const rows = sides
    .flatMap((side) =>
      marks.bySide[side.id].map((marker) => ({ marker, label: side.label }))
    )
    .sort((a, b) => a.marker.n - b.marker.n)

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
              selected={marks.selectedId === marker.id}
              onSelect={() => marks.select(marker.id)}
            />
          ))}
        </ItemGroup>
      ) : (
        <Empty className="items-start p-0 text-left">
          <EmptyDescription>Ezen a szélességen nincs jelölés</EmptyDescription>
        </Empty>
      )}
    </section>
  )
}
