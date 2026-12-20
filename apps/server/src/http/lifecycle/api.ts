import { ReviewsGroup } from "@easter-review-desk/contract/http/reviews/group"
import { HttpApi } from "effect/http-api"

export const lifecycleApi = HttpApi.make("review-desk").add(ReviewsGroup)
