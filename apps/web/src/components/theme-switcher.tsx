import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { Preferences } from "@easter-review-desk/http-contract/preferences/preferences"
import { applicationLabels } from "@easter-review-desk/translations/labels"
import { useTranslation } from "@easter-review-desk/i18n/react"
import { useId } from "react"
import { config } from "@/config"
import { useTheme } from "@/components/theme-provider"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export function ThemeSwitcher() {
  const { mode, saving, save } = useTheme()
  const modeLabel = useId()
  const languageId = useId()
  const { t, i18n } = useTranslation("web")
  const { language, languageNames } = applicationLabels(i18n.t)
  const languages = Language.literals.map(value => ({ value, label: languageNames[value] }))
  const modes: Record<NonNullable<Preferences["mode"]>, string> = {
    light: t("modes.light"),
    dark: t("modes.dark"),
    system: t("modes.system"),
  }
  return (
    <FieldGroup className="gap-3">
      <Field data-disabled={saving || undefined}>
        <FieldLabel id={modeLabel}>{t("mode")}</FieldLabel>
        <ToggleGroup
          aria-labelledby={modeLabel}
          value={[mode]}
          disabled={saving}
          onValueChange={([value]) => {
            if (value === "light" || value === "dark" || value === "system") save({ mode: value })
          }}
        >
          {Object.entries(modes).map(([value, label]) => (
            <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      <Field data-disabled={saving || undefined}>
        <FieldLabel htmlFor={languageId}>{language}</FieldLabel>
        <Select
          items={languages}
          value={languages.find(item => item.value === i18n.language)?.value}
          onValueChange={(value) => { if (value && value !== i18n.language) save({ language: value }) }}
          disabled={saving}
        >
          <SelectTrigger id={languageId} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent {...config.popup} {...config.select}>
            <SelectGroup>
              {languages.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
    </FieldGroup>
  )
}
