import { themeItems } from "@easter-review-desk/theme/runtime/theme-preference"
import { useId } from "react"
import { config } from "@/config"
import { useTheme } from "@/components/theme-provider"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export function ThemeSwitcher() {
  const { theme, mode, saving, save } = useTheme()
  const themeId = useId()
  const modeLabel = useId()
  return (
    <FieldGroup className="gap-3">
      <Field data-disabled={saving || undefined}>
        <FieldLabel htmlFor={themeId}>Téma</FieldLabel>
        <Select
          items={themeItems}
          value={theme}
          onValueChange={(value) => { if (value && value !== theme) save({ theme: value }) }}
          disabled={saving}
        >
          <SelectTrigger id={themeId} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent {...config.popup} {...config.select}>
            <SelectGroup>
              {themeItems.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      <Field data-disabled={saving || undefined}>
        <FieldLabel id={modeLabel}>Mód</FieldLabel>
        <ToggleGroup
          aria-labelledby={modeLabel}
          value={[mode]}
          disabled={saving}
          onValueChange={([value]) => {
            if (value === "light" || value === "dark" || value === "system") save({ mode: value })
          }}
        >
          <ToggleGroupItem value="light">Világos</ToggleGroupItem>
          <ToggleGroupItem value="dark">Sötét</ToggleGroupItem>
          <ToggleGroupItem value="system">Rendszer</ToggleGroupItem>
        </ToggleGroup>
      </Field>
    </FieldGroup>
  )
}
