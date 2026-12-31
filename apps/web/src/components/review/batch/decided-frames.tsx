import { PixelWidth } from "../pixel-width"
import { Fragment } from "react"
import { Trans, useTranslation } from "@easter-review-desk/i18n/runtime"
import { useId } from "react"
import type { Frame } from "@easter-review-desk/domain-schemas/media"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Empty, EmptyDescription } from "@/components/ui/empty"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { ScrollArea } from "@/components/ui/scroll-area"
import { decidedFrames, type BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import { Verdict } from "./batch-parts"

function FrameThumbnail({ frame }: { frame: Frame }) {
  const { t } = useTranslation("web")
  const label = t("editors.frame", { page: frame.page, width: frame.shot.width })
  return (
    <Dialog>
      <DialogTrigger
        render={<button type="button" aria-label={t("editors.zoom", { label })} />}
        className="block w-20 overflow-hidden rounded-sm border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <img
          src={frame.shot.src}
          alt=""
          className="block max-h-24 w-full object-cover object-top"
        />
      </DialogTrigger>
      <DialogContent
        className="max-h-[90dvh] p-0 sm:max-w-4xl"
        showCloseButton={false}
      >
        <ScrollArea className="max-h-[inherit] min-w-0 *:data-[slot=scroll-area-viewport]:max-h-[inherit]">
          <div className="grid gap-4 p-4">
            <DialogHeader className="flex-row items-center justify-between gap-3">
              <DialogTitle>{label}</DialogTitle>
              <DialogClose render={<Button variant="outline" />}>
                {t("editors.close")}
              </DialogClose>
            </DialogHeader>
            <img
              src={frame.shot.src}
              alt={label}
              className="block h-auto w-full"
              style={{ maxWidth: frame.shot.width }}
            />
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}

/** Lists every rated picture under the close button so any frame can be zoomed or reopened. */
export function DecidedFrames({
  review,
  selectedId,
  selectionDisabled,
  onSelect,
}: {
  review: BatchReview
  selectedId?: string
  selectionDisabled: boolean
  onSelect: (frame: Frame) => void
}) {
  const { t } = useTranslation("web")
  const headingId = useId()
  const decided = decidedFrames(review)
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId}><Trans ns="web" i18nKey="editors.batch.reviewed" count={decided.length} components={{ part: <Fragment /> }} /></h2>
      {decided.length ? (
        <ItemGroup role="list" aria-labelledby={headingId}>
          {decided.map((frame) => (
            <Item
              role="listitem"
              key={frame.id}
              className="items-start"
              size="sm"
              variant={selectedId === frame.id ? "muted" : "outline"}
            >
              <ItemMedia>
                <FrameThumbnail frame={frame} />
              </ItemMedia>
              <ItemContent className="min-w-24 items-start">
                <ItemTitle>
                  {frame.page} · <PixelWidth width={frame.shot.width} />
                </ItemTitle>
                <Verdict frame={frame} />
                {frame.note ? <p className="wrap-anywhere">{frame.note}</p> : null}
              </ItemContent>
              <ItemActions>
                <Button
                  variant="outline"
                  size="sm"
                  aria-current={selectedId === frame.id || undefined}
                  aria-label={t("editors.batch.returnLabel", { page: frame.page, width: frame.shot.width })}
                  disabled={selectionDisabled}
                  focusableWhenDisabled
                  className="aria-disabled:opacity-50"
                  onClick={() => {
                    onSelect(frame)
                  }}
                >
                  {t("editors.batch.return")}
                </Button>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      ) : (
        <Empty className="items-start p-0 text-left">
          <EmptyDescription>{t("editors.batch.noneReviewed")}</EmptyDescription>
        </Empty>
      )}
    </section>
  )
}
