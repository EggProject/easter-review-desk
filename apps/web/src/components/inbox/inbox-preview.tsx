import { config } from "@/config"
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Item, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item"
import { Kbd } from "@/components/ui/kbd"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useDesk } from "@/lib/desk-context"
import { waitingLabel } from "@/lib/review-logic"
import { reviewThumbs } from "@/lib/review-view"
import type { Review } from "@/lib/types"
import { InboxBadges } from "./inbox-badges"

export function InboxPreview({
  review,
  onOpen,
}: {
  review: Review
  onOpen: () => void
}) {
  const { state } = useDesk()
  const shots = reviewThumbs(review, config.thumbnails.preview)
  const newest = review.comments.at(-1)
  return (
    <ScrollArea
      render={<section />}
      aria-label="Előnézet"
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
                alt={`${String(shot.width)} px széles képernyőkép`}
                className="aspect-video w-full rounded-md object-cover"
              />
            ))}
          </div>
        )}
        {review.options.length > 0 && (
          <ItemGroup role="group" aria-label="Lehetőségek">
            {review.options.map((option) => (
              <Item key={option.id} variant="outline">
                <ItemContent>
                  <ItemTitle>{option.label}</ItemTitle>
                  <p>{option.description}</p>
                </ItemContent>
                {option.recommended && (
                  <Badge variant="secondary">Javasolt</Badge>
                )}
              </Item>
            ))}
          </ItemGroup>
        )}
        {newest && (
          <div className="flex flex-col gap-1">
            <h3>Legutóbbi megjegyzés</h3>
            <p className="whitespace-pre-wrap">{newest.text}</p>
            <p>{waitingLabel(newest.at, state.now)}</p>
          </div>
        )}
        <OpenReviewButton onOpen={onOpen} />
      </ScrollAreaPrimitive.Content>
    </ScrollArea>
  )
}

function OpenReviewButton({ onOpen }: { onOpen: () => void }) {
  return (
    <Button className="self-start" onClick={onOpen}>
      Megnyitás{" "}
      <Kbd data-icon="inline-end" className="translate-x-0.5">
        <span aria-hidden="true">⏎</span>
        <span className="sr-only">Enter</span>
      </Kbd>
    </Button>
  )
}
