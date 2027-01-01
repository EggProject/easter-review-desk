import { config as transportSettings } from "../settings.ts"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { Context, Layer } from "effect"
import { htmlRoutes } from "@easter-review-desk/hyper-transport/http/html/routes"
import { apiRoutes } from "@easter-review-desk/hyper-transport/routes"

const handlers = (folder: string, deskAddress: URL) =>
  Layer.merge(apiRoutes(folder), htmlRoutes(transportSettings, folder, deskAddress))

export const RouteFactory = Context.Reference<typeof handlers>("server/runtime/RouteFactory", {
  defaultValue: () => handlers,
})

export const routeServices = Layer.merge(ImageService.layer, MediaFinalizer.layer)

export const routes = (folder: string, deskAddress: URL, register = handlers) =>
  register(folder, deskAddress).pipe(Layer.provideMerge(routeServices))
