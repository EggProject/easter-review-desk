import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Item, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item"
import { Kbd } from "@/components/ui/kbd"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { waitingLabel } from "@easter-review-desk/review-state/lib/review-logic"
import { reviewThumbs } from "@easter-review-desk/review-state/lib/review-view"
import type { Review } from "@easter-review-desk/review-state/lib/types"
import { InboxBadges } from "./inbox-badges"

export function InboxPreview({
  review,
  onOpen,
}: {
  review: Review
  onOpen: () => void
}) {
  const { t } = useTranslation("web")
  const { state } = useDesk()
  const shots = reviewThumbs(review, config.thumbnails.preview)
  const newest = review.comments.at(-1)
  return (
    <ScrollArea
      render={<section />}
      aria-label={t("navigation.list.preview")}
      className="h-full min-w-0"
    >
      <ScrollAreaPrimitive.Content
        className="flex flex-col gap-4 p-4"
        style={{ minWidth: "auto" }}
      >
        <header className="flex flex-col gap-2">
          <h2>{review.title}</h2>
          <InboxBadges review={review} interactive />
        </header>
        <p>{review.question}</p>
        {shots.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {shots.map((shot) => (
              <img
                key={shot.id}
                src={shot.src}
                alt={t("navigation.screenshot", { width: shot.width })}
                className="aspect-video w-full rounded-md object-cover"
              />
            ))}
          </div>
        )}
        {review.options.length > 0 && (
          <ItemGroup role="group" aria-label={t("navigation.list.options")}>
            {review.options.map((option) => (
              <Item key={option.id} variant="outline">
                <ItemContent>
                  <ItemTitle>{option.label}</ItemTitle>
                  <p>{option.description}</p>
                </ItemContent>
                {option.recommended && (
                  <Badge variant="secondary">{t("navigation.list.recommended")}</Badge>
                )}
              </Item>
            ))}
          </ItemGroup>
        )}
        {newest && (
          <div className="flex flex-col gap-1">
            <h3>{t("navigation.list.latestNote")}</h3>
            <p className="whitespace-pre-wrap">{newest.text}</p>
            <p>{waitingLabel(newest.at, state.now, t)}</p>
          </div>
        )}
        <OpenReviewButton onOpen={onOpen} />
      </ScrollAreaPrimitive.Content>
    </ScrollArea>
  )
}

function OpenReviewButton({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation("web")
  return (
    <Button className="self-start" onClick={onOpen}>
      {t("navigation.open")}{" "}
      <Kbd data-icon="inline-end" className="translate-x-0.5">
        <span aria-hidden="true">⏎</span>
        <span className="sr-only">{t("key.enter")}</span>
      </Kbd>
    </Button>
  )
}
