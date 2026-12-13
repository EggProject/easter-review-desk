import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { markColorClasses } from "@/lib/mark-colors"
import { cn } from "cn"
import type { MarkColor, MarkPicture } from "@/lib/types"

export function HtmlMarkPicture({
  color,
  number,
  picture,
  disabled,
}: {
  color: MarkColor
  number: number
  picture: MarkPicture
  disabled: boolean
}) {
  return (
    <Dialog>
      <DialogTrigger
        render={<Button type="button" variant="outline" />}
        disabled={disabled}
        aria-label={`${number}. jelölés képe`}
      >
        Kép
      </DialogTrigger>
      <DialogContent
        className="max-h-[90dvh] p-0 sm:max-w-3xl"
        showCloseButton={false}
      >
        <ScrollArea className="max-h-[inherit] min-w-0 *:data-[slot=scroll-area-viewport]:max-h-[inherit]">
          <div className="grid gap-4 p-4">
            <DialogHeader className="flex-row items-center justify-between gap-3">
              <DialogTitle>{number}. jelölés képe</DialogTitle>
              <DialogClose render={<Button variant="outline" />}>
                Bezárás
              </DialogClose>
            </DialogHeader>
            <div className="relative min-h-max min-w-0 overflow-hidden">
              <img
                src={picture.src}
                width={picture.width}
                height={picture.height}
                className="block h-auto w-full"
                alt="A megjelölt HTML-oldal"
              />
              {picture.w > 0 && picture.h > 0 && (
                <div
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute border-2",
                    markColorClasses[color].border
                  )}
                  style={{
                    left: `${picture.x * 100}%`,
                    top: `${picture.y * 100}%`,
                    width: `${picture.w * 100}%`,
                    height: `${picture.h * 100}%`,
                  }}
                />
              )}
            </div>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
