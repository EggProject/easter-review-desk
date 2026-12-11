import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty"
export function InboxScreen() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Várakozók</EmptyTitle>
        <EmptyDescription>
          Ez a képernyő a következő lépésben készül el
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
