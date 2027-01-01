import { Layer } from "effect"
import { SubmissionPrincipal } from "@easter-review-desk/identity/principal"
import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { deskRoutes } from "./http/desk-routes.ts"
import { ReviewWrites } from "./services.ts"
import { reviewHandlers } from "./http/reviews.ts"
import { eventHandlers } from "@easter-review-desk/event-delivery/event-delivery"
import { mediaHandlers } from "./http/media/handler.ts"
import { queryHandlers } from "./http/queries/search-and-list.ts"
import { sessionHandlers } from "./http/sessions/handlers.ts"
import { submissionHandlers } from "./http/submissions/handlers.ts"
import { tasksHandlers } from "./http/tasks/handlers.ts"

export const apiRoutes = (folder: string, writes = ReviewWrites.layer) => deskRoutes(ReviewDeskApi).pipe(Layer.provide([
  reviewHandlers.pipe(Layer.provide(writes)), eventHandlers, mediaHandlers(folder), queryHandlers, sessionHandlers,
  submissionHandlers(folder, SubmissionPrincipal), tasksHandlers,
]))
