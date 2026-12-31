import { useId } from "react"
import { useTranslation } from "@easter-review-desk/i18n/react"
import { Field, FieldError, FieldLabel } from "@easter-review-desk/web/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@easter-review-desk/web/ui/select"

const none = "none"
const choicePrefix = "id:"
const choiceValue = (target: string) => target === "" ? none : choicePrefix + target

export function TargetSelect({
  id,
  label,
  choices,
  value,
  onChange,
  disabled,
}: {
  id: string
  label: string
  choices: readonly string[]
  value: string
  onChange: (value: string) => void
  disabled: boolean
}) {
  const { t } = useTranslation("extension")
  const errorId = useId()
  const selected = choiceValue(value)
  const unavailable = value !== "" && !choices.includes(value)
  // Base UI resets a selected item when it disappears. Keep it until the user chooses.
  const options = unavailable ? [value, ...choices] : choices
  const items = [
    { value: none, label: t("panel.none") },
    ...options.map((choice) => ({ value: choiceValue(choice), label: choice })),
  ]
  return (
    <Field data-disabled={disabled || undefined} data-invalid={unavailable || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        items={items}
        value={selected}
        onValueChange={(next) => { if (next) onChange(next === none ? "" : next.slice(choicePrefix.length)) }}
        disabled={disabled}
      >
        <SelectTrigger
          id={id}
          className="w-full"
          aria-invalid={unavailable || undefined}
          aria-describedby={unavailable ? errorId : undefined}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value} disabled={unavailable && item.value === selected}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {unavailable && <FieldError id={errorId}>{t("panel.unavailableTarget")}</FieldError>}
    </Field>
  )
}
