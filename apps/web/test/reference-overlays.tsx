import type { ExampleLabels } from "@easter-review-desk/test-fixtures/browser/control-labels"
import { useState } from "react"
import { ReviewDeskLogo } from "../src/components/review-desk-logo"
import {
  CompareSlider, CompareSliderAfter, CompareSliderBefore, CompareSliderHandle, CompareSliderLabel,
} from "../src/components/ui/compare-slider"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger,
} from "../src/components/ui/dropdown-menu"
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger,
} from "../src/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../src/components/ui/tooltip"

export function ReferenceOverlays({ labels }: { labels: ExampleLabels }) {
  const [selection, select] = useState("")
  return (
    <div className="control-example-group">
      <div data-example="dropdown-menu">
        <DropdownMenu>
          <DropdownMenuTrigger>{labels.decisions}</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuGroup aria-label={labels.decisions}>
              <DropdownMenuItem onClick={() => { select(labels.accept) }}>{labels.accept}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => { select(labels.change) }}>{labels.change}</DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <output>{selection}</output>
      </div>
      <div data-example="sheet">
        <Sheet>
          <SheetTrigger>{labels.sidebar}</SheetTrigger>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>{labels.inbox}</SheetTitle>
              <SheetDescription>{labels.empty}</SheetDescription>
            </SheetHeader>
          </SheetContent>
        </Sheet>
      </div>
      <div data-example="tooltip">
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger>{labels.keys}</TooltipTrigger>
            <TooltipContent>{labels.enter}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      <div data-example="compare-slider">
        <CompareSlider aria-label={labels.current}>
          <CompareSliderAfter>
            <div className="control-example-image" data-side="after">
              <ReviewDeskLogo variant="wordmark" className="control-example-logo" />
            </div>
          </CompareSliderAfter>
          <CompareSliderBefore>
            <div className="control-example-image" data-side="before">
              <ReviewDeskLogo variant="mark" className="control-example-logo" />
            </div>
          </CompareSliderBefore>
          <CompareSliderLabel side="before">{labels.current}</CompareSliderLabel>
          <CompareSliderLabel side="after">{labels.change}</CompareSliderLabel>
          <CompareSliderHandle />
        </CompareSlider>
      </div>
    </div>
  )
}
