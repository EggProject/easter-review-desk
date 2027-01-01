import { Alert, AlertDescription, AlertTitle } from "@easter-review-desk/ui-alert/alert"
import { Avatar } from "@easter-review-desk/ui-avatar/avatar"
import { Badge } from "@easter-review-desk/ui-badge/badge"
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@easter-review-desk/ui-breadcrumb/breadcrumb"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@easter-review-desk/ui-card/card"
import { DecisionNotes } from "@easter-review-desk/ui-decision-text/decision-text"
import { DirectionProvider } from "@easter-review-desk/ui-direction/direction"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@easter-review-desk/ui-empty/empty"
import { ErrorState } from "@easter-review-desk/ui-error-state/error-state"
import { ReviewDeskLogo } from "@easter-review-desk/ui-review-desk-logo/review-desk-logo"
import { Separator } from "@easter-review-desk/ui-separator/separator"
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { ExampleProps } from "./control-samples.ts"

export const ControlFeedback = Html.component({
  name: "ControlFeedback",
  props: ExampleProps,
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: () => null,
  view: h => {
    const { images, labels } = h.props
    return DirectionProvider(h, {
      view: direction => h.div.class("control-example-group").attr("dir", direction).children(
        h.div.attr("data-example", "review-desk-logo").children(
          ReviewDeskLogo(h, { images, variant: "wordmark" }).class("control-example-logo"),
        ),
        h.div.attr("data-example", "breadcrumb").children(
          Breadcrumb(h, labels.breadcrumb).children(
            BreadcrumbList(h).children(
              BreadcrumbItem(h).children(BreadcrumbLink(h, "#inbox").children(labels.inbox)),
              BreadcrumbSeparator(h),
              BreadcrumbItem(h).children(BreadcrumbPage(h).children(labels.decisions)),
            ),
          ),
        ),
        h.div.attr("data-example", "card").children(
          Card(h).children(
            CardHeader(h).children(
              CardTitle(h).children(labels.decisions),
              CardDescription(h).children(labels.saved),
            ),
            CardContent(h).children(
              h.div.class("control-example-line").children(
                Avatar(h, {
                  props: {},
                  view: avatar => avatar.root(h.span).children(avatar.fallback(h.span)?.children(labels.initials)),
                }),
                labels.user,
                Badge(h).children(labels.accepted),
              ),
            ),
          ),
        ),
        h.div.attr("data-example", "decision-text").children(DecisionNotes(h, labels.notes)),
        h.div.attr("data-example", "separator").children(Separator(h)),
        h.div.attr("data-example", "alert").children(
          Alert(h).children(
            AlertTitle(h).children(labels.saved),
            AlertDescription(h).children(labels.accepted),
          ),
        ),
        h.div.attr("data-example", "empty").children(
          Empty(h).children(
            EmptyHeader(h).children(
              EmptyTitle(h).children(labels.inbox),
              EmptyDescription(h).children(labels.empty),
            ),
          ),
        ),
        h.div.attr("data-example", "error-state").children(
          ErrorState(h, { title: labels.title, description: labels.description }),
        ),
      ),
    })
  },
})
