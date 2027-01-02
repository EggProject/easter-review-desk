import type { ExampleLabels } from "@easter-review-desk/test-fixtures/browser/control-labels"
import { useState } from "react"
import { Button } from "../src/components/ui/button"
import { ButtonGroup } from "../src/components/ui/button-group"
import { Field, FieldLabel } from "../src/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput } from "../src/components/ui/input-group"
import { RadioGroup, RadioGroupItem } from "../src/components/ui/radio-group"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "../src/components/ui/select"
import { Slider } from "../src/components/ui/slider"
import { ToggleGroup, ToggleGroupItem } from "../src/components/ui/toggle-group"

export function ReferenceChoices({ labels }: { labels: ExampleLabels }) {
  const [decision, setDecision] = useState("")
  return (
    <div className="control-example-group">
      <div data-example="field">
        <Field>
          <FieldLabel htmlFor="contact">{labels.email}</FieldLabel>
          <div data-example="input-group">
            <InputGroup>
              <InputGroupInput id="contact" type="email" />
              <InputGroupAddon>{labels.user}</InputGroupAddon>
            </InputGroup>
          </div>
        </Field>
      </div>
      <div data-example="button-group">
        <ButtonGroup>
          <Button variant="outline" onClick={() => { setDecision(labels.change); }}>{labels.change}</Button>
          <Button variant="outline" onClick={() => { setDecision(labels.accept); }}>{labels.accept}</Button>
        </ButtonGroup>
        <output>{decision}</output>
      </div>
      <div data-example="toggle-group">
        <ToggleGroup defaultValue={["all"]} aria-label={labels.current}>
          <ToggleGroupItem value="all">{labels.all}</ToggleGroupItem>
          <ToggleGroupItem value="active">{labels.active}</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div data-example="radio-group">
        <RadioGroup defaultValue="inbox" aria-label={labels.sidebar}>
          <RadioGroupItem value="inbox" aria-label={labels.inbox} />
          <RadioGroupItem value="decisions" aria-label={labels.decisions} />
        </RadioGroup>
      </div>
      <div data-example="slider">
        <Slider min={0} max={100} defaultValue={[40]} aria-label={labels.current} />
      </div>
      <div data-example="select">
        <Select items={{ inbox: labels.inbox, decisions: labels.decisions }} defaultValue="inbox">
          <SelectTrigger aria-label={labels.sidebar}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="inbox">{labels.inbox}</SelectItem>
              <SelectItem value="decisions">{labels.decisions}</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}
