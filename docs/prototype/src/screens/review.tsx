import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty"
export function ReviewScreen({ reviewId }: { reviewId: string }) {
  void reviewId
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Tétel</EmptyTitle>
        <EmptyDescription>
          Ez a képernyő a következő lépésben készül el
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
