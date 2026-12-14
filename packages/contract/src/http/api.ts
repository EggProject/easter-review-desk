import { HttpApi, OpenApi } from "effect/http-api"
import { documentSessionBody } from "../openapi/session-body.ts"
import { EventsGroup } from "./events/group.ts"
import { MediaGroup } from "./media/group.ts"
import { QueriesGroup } from "./queries/group.ts"
import { ReviewsGroup } from "./reviews/group.ts"
import { SessionsGroup } from "./sessions/group.ts"
import { SubmissionsGroup } from "./submissions/group.ts"
import { TasksGroup } from "./tasks/group.ts"

export const ReviewDeskApi = HttpApi.make("review-desk")
  .add(
    EventsGroup,
    MediaGroup,
    QueriesGroup,
    ReviewsGroup,
    SessionsGroup.add(
      SessionsGroup.endpoints.announce.annotate(OpenApi.Transform, documentSessionBody),
      SessionsGroup.endpoints.read.annotate(OpenApi.Transform, documentSessionBody),
    ),
    SubmissionsGroup,
    TasksGroup,
  )
