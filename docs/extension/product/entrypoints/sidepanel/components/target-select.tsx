import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "./ui/select"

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
  const items = [
    { value: "", label: "Nincs megadva" },
    ...choices.map((choice) => ({ value: choice, label: choice })),
  ]
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select items={items} value={value} onValueChange={(next) => { onChange(next ?? "") }} disabled={disabled}>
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
