import type { ExampleLabels } from "@easter-review-desk/test-fixtures/browser/control-labels"
import { Checkbox } from "../src/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../src/components/ui/collapsible"
import { Input } from "../src/components/ui/input"
import { Kbd } from "../src/components/ui/kbd"
import { Label } from "../src/components/ui/label"
import { Progress, ProgressLabel } from "../src/components/ui/progress"
import { ScrollArea } from "../src/components/ui/scroll-area"
import { Skeleton } from "../src/components/ui/skeleton"
import { Spinner } from "../src/components/ui/spinner"
import { Switch } from "../src/components/ui/switch"
import { Textarea } from "../src/components/ui/textarea"
import { Toggle } from "../src/components/ui/toggle"

export function ReferenceFields({ labels }: { labels: ExampleLabels }) {
  return (
    <div className="control-example-group">
      <div data-example="input">
        <Label htmlFor="example-email">{labels.email}</Label>
        <Input type="email" id="example-email" />
      </div>
      <div data-example="textarea">
        <Label htmlFor="example-comment">{labels.comment}</Label>
        <Textarea id="example-comment" />
      </div>
      <div data-example="choices" className="control-example-line">
        <Checkbox aria-label={labels.all} />
        <Switch aria-label={labels.active} />
        <Toggle>{labels.accept}</Toggle>
        <Kbd>{labels.enter}</Kbd>
      </div>
      <div data-example="collapsible">
        <Collapsible>
          <CollapsibleTrigger>{labels.more}</CollapsibleTrigger>
          <CollapsibleContent>{labels.keys}</CollapsibleContent>
        </Collapsible>
      </div>
      <div data-example="progress">
        <Progress value={50}><ProgressLabel>{labels.loading}</ProgressLabel></Progress>
      </div>
      <div data-example="skeleton"><Skeleton className="control-example-skeleton" /></div>
      <div data-example="spinner"><Spinner /></div>
      <div data-example="scroll-area">
        <ScrollArea className="control-example-scroll">
          {[labels.inbox, labels.all, labels.decisions, labels.keys, labels.sidebar].map(text => <p key={text}>{text}</p>)}
        </ScrollArea>
      </div>
    </div>
  )
}
