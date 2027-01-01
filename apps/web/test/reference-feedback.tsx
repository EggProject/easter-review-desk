import type { ExampleLabels } from "@easter-review-desk/test-fixtures/browser/control-labels"
import { DecisionNotes } from "../src/components/decisions/decision-text"
import { ErrorState } from "../src/components/error-state"
import { ReviewDeskLogo } from "../src/components/review-desk-logo"
import { Alert, AlertDescription, AlertTitle } from "../src/components/ui/alert"
import { Avatar, AvatarFallback } from "../src/components/ui/avatar"
import { Badge } from "../src/components/ui/badge"
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "../src/components/ui/breadcrumb"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../src/components/ui/card"
import { useDirection } from "../src/components/ui/direction"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "../src/components/ui/empty"
import { Separator } from "../src/components/ui/separator"

export function ReferenceFeedback({ labels }: { labels: ExampleLabels }) {
  const direction = useDirection()
  return (
    <div className="control-example-group" dir={direction}>
      <div data-example="review-desk-logo">
        <ReviewDeskLogo variant="wordmark" className="control-example-logo" />
      </div>
      <div data-example="breadcrumb">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem><BreadcrumbLink href="#inbox">{labels.inbox}</BreadcrumbLink></BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem><BreadcrumbPage>{labels.decisions}</BreadcrumbPage></BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </div>
      <div data-example="card">
        <Card>
          <CardHeader>
            <CardTitle>{labels.decisions}</CardTitle>
            <CardDescription>{labels.saved}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="control-example-line">
              <Avatar><AvatarFallback>{labels.initials}</AvatarFallback></Avatar>
              {labels.user}
              <Badge>{labels.accepted}</Badge>
            </div>
          </CardContent>
        </Card>
      </div>
      <div data-example="decision-text">
        <DecisionNotes source={{ note: labels.comment }} />
      </div>
      <div data-example="separator"><Separator /></div>
      <div data-example="alert">
        <Alert>
          <AlertTitle>{labels.saved}</AlertTitle>
          <AlertDescription>{labels.accepted}</AlertDescription>
        </Alert>
      </div>
      <div data-example="empty">
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{labels.inbox}</EmptyTitle>
            <EmptyDescription>{labels.empty}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
      <div data-example="error-state"><ErrorState title={labels.title} description={labels.description} /></div>
    </div>
  )
}
