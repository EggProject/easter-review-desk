import { HttpApi } from "effect/http-api"
import { EventsGroup } from "@easter-review-desk/http-contract/events/group"
import { MediaGroup } from "@easter-review-desk/http-contract/media/group"
import { QueriesGroup } from "@easter-review-desk/http-contract/queries/group"
import { ReviewsGroup } from "@easter-review-desk/http-contract/reviews/group"

export const changesApi = HttpApi.make("review-desk").add(EventsGroup, MediaGroup, QueriesGroup, ReviewsGroup)
