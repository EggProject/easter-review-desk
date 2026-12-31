import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { Context, Layer } from "effect"
import { deskRoutes } from "../http/desk-routes.ts"
import { postCommitHandlers } from "../http/events/post-commit.ts"
import { eventHandlers } from "../http/events/stream.ts"
import { htmlRoutes } from "../http/html/routes.ts"
import { mediaHandlers } from "../http/media/handler.ts"
import { queryHandlers } from "../http/queries/search-and-list.ts"
import { sessionHandlers } from "../http/sessions/handlers.ts"
import { submissionHandlers } from "../http/submissions/handlers.ts"
import { tasksHandlers } from "../http/tasks/handlers.ts"

const apiRoutes = (folder: string) => deskRoutes(ReviewDeskApi).pipe(Layer.provide([
  postCommitHandlers, eventHandlers, mediaHandlers(folder), queryHandlers, sessionHandlers,
  submissionHandlers(folder), tasksHandlers,
]))

export const routes = (folder: string, deskAddress: URL) =>
  Layer.merge(apiRoutes(folder), htmlRoutes(folder, deskAddress))

export const RouteFactory = Context.Reference<typeof routes>("server/runtime/RouteFactory", {
  defaultValue: () => routes,
})
