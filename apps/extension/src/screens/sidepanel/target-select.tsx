import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { Field, FieldLabel } from "@easter-review-desk/web/ui/field"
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
  const items = [
    { value: none, label: t("panel.none") },
    ...choices.map((choice) => ({ value: choiceValue(choice), label: choice })),
  ]
  return (
    <Field data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        items={items}
        value={choiceValue(value)}
        onValueChange={(next) => { if (next) onChange(next === none ? "" : next.slice(choicePrefix.length)) }}
        disabled={disabled}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}
