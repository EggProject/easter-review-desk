import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { HttpApi } from "effect/http-api"

export const marksApi = HttpApi.make("review-desk").add(ReviewsGroup)
