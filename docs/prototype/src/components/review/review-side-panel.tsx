import type { ReactNode } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { Review } from "@/lib/types"
import { ReviewDecision } from "./review-decision"
import { ReviewComments, ReviewFacts, ReviewRounds } from "./review-details"

export function ReviewSidePanel({
  review,
  decisionSlot,
  factsSlot,
}: {
  review: Review
  decisionSlot?: ReactNode
  factsSlot?: ReactNode
}) {
  return (
    <Tabs defaultValue="decision" className="min-w-0 p-4">
      <TabsList className="max-w-full flex-wrap group-data-horizontal/tabs:h-auto">
        <TabsTrigger value="decision">Döntés</TabsTrigger>
        <TabsTrigger value="comments">
          Megjegyzések ({review.comments.length})
        </TabsTrigger>
        <TabsTrigger value="rounds">Körök ({review.rounds.length})</TabsTrigger>
        <TabsTrigger value="facts">Adatok</TabsTrigger>
      </TabsList>
      <TabsContent value="decision" keepMounted className="flex flex-col gap-3">
        <p>{review.question}</p>
        {decisionSlot === undefined ? (
          <ReviewDecision review={review} />
        ) : (
          decisionSlot
        )}
      </TabsContent>
      <TabsContent value="comments" keepMounted>
        <ReviewComments review={review} />
      </TabsContent>
      <TabsContent value="rounds">
        <ReviewRounds review={review} />
      </TabsContent>
      <TabsContent value="facts">
        <div className="flex flex-col gap-3">
          <ReviewFacts review={review} />
          {factsSlot}
        </div>
      </TabsContent>
    </Tabs>
  )
}
