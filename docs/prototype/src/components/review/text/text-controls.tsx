import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { shortQuote } from "@/lib/mark-view"
import type { Passage } from "@/lib/types"
import type { Ref } from "react"

export function TextControls({
  layout,
  onLayout,
  layoutDisabled,
  stats,
  selection,
  enabled,
  buttonRef,
  onMark,
}: {
  layout: "side" | "combined"
  onLayout(value: "side" | "combined"): void
  layoutDisabled: boolean
  stats: { removed: number; added: number }
  selection: Passage | null
  enabled: boolean
  buttonRef: Ref<HTMLButtonElement>
  onMark(): void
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
      <Button
        ref={buttonRef}
        focusableWhenDisabled
        disabled={!enabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onMark}
      >
        Kijelölés megjelölése
      </Button>
      {selection && layout === "side" && <p>„{shortQuote(selection.quote)}”</p>}
    </div>
  )
}
