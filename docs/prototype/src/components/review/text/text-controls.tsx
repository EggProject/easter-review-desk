import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export function TextControls({
  layout,
  onLayout,
  layoutDisabled,
  stats,
  canMark,
}: {
  layout: "side" | "combined"
  onLayout(value: "side" | "combined"): void
  layoutDisabled: boolean
  stats: { removed: number; added: number }
  canMark: boolean
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ToggleGroup
        aria-label="Szövegnézet"
        disabled={layoutDisabled}
        value={[layout]}
        onValueChange={(value) => {
          if (value[0] === "side" || value[0] === "combined") onLayout(value[0])
        }}
        variant="outline"
      >
        <ToggleGroupItem value="side">Egymás mellett</ToggleGroupItem>
        <ToggleGroupItem value="combined">Egyben</ToggleGroupItem>
      </ToggleGroup>
      <p>
        {stats.removed} szó törölve, {stats.added} szó hozzáadva
      </p>
      {canMark && (
        <p className="text-muted-foreground">
          Jelölj ki egy szövegrészt, és megjelölheted.
        </p>
      )}
    </div>
  )
}
