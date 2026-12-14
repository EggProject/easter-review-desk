import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group"
import { cn } from "cn"

export type TextLayout = "side" | "combined"

export function TextControls({
  layout,
  onLayout,
  layoutDisabled,
  stats,
  canMark,
}: {
  layout: TextLayout
  onLayout: (value: TextLayout) => void
  layoutDisabled: boolean
  stats: { removed: number; added: number }
  canMark: boolean
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* A dimmed control that keeps its focus tells the person why the view cannot change while a mark draft is open. */}
      <ToggleGroup
        data-testid="text-view-selector"
        aria-label="Szövegnézet"
        aria-disabled={layoutDisabled || undefined}
        value={[layout]}
        onValueChange={(value) => {
          if (layoutDisabled) return
          if (value[0] === "side" || value[0] === "combined") onLayout(value[0])
        }}
        variant="outline"
      >
        <ToggleGroupItem
          value="side"
          aria-disabled={layoutDisabled || undefined}
          className={cn(layoutDisabled && "opacity-50")}
        >
          Egymás mellett
        </ToggleGroupItem>
        <ToggleGroupItem
          value="combined"
          aria-disabled={layoutDisabled || undefined}
          className={cn(layoutDisabled && "opacity-50")}
        >
          Egyben
        </ToggleGroupItem>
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
