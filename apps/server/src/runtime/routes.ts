import { ImageService } from "@easter-review-desk/review-operations/images"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { SubmissionPrincipal } from "@easter-review-desk/identity/principal"
import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { Context, Layer } from "effect"
import { deskRoutes } from "../http/desk-routes.ts"
import { postCommitHandlers } from "../http/reviews.ts"
import { eventHandlers } from "@easter-review-desk/event-delivery/event-delivery"
import { htmlRoutes } from "../http/html/routes.ts"
import { mediaHandlers } from "../http/media/handler.ts"
import { queryHandlers } from "../http/queries/search-and-list.ts"
import { sessionHandlers } from "../http/sessions/handlers.ts"
import { submissionHandlers } from "../http/submissions/handlers.ts"
import { tasksHandlers } from "../http/tasks/handlers.ts"

const apiRoutes = (folder: string) => deskRoutes(ReviewDeskApi).pipe(Layer.provide([
  postCommitHandlers, eventHandlers, mediaHandlers(folder), queryHandlers, sessionHandlers,
  submissionHandlers(folder, SubmissionPrincipal), tasksHandlers,
]))

const handlers = (folder: string, deskAddress: URL) =>
  Layer.merge(apiRoutes(folder), htmlRoutes(folder, deskAddress))

export const RouteFactory = Context.Reference<typeof handlers>("server/runtime/RouteFactory", {
  defaultValue: () => handlers,
})

export const routes = (folder: string, deskAddress: URL, register = handlers) =>
  register(folder, deskAddress).pipe(Layer.provideMerge(Layer.merge(ImageService.layer, MediaFinalizer.layer)))
