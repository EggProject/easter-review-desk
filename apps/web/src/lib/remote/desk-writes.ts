import { ReviewsGroup } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { SubmissionsGroup } from "@easter-review-desk-mcp/contract/http/submissions/group"
import { Effect } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http"
import { HttpApi, HttpApiClient } from "effect/http-api"
import { toast } from "@/components/ui/toast"

const api = HttpApi.make("review-desk").add(ReviewsGroup, SubmissionsGroup)
type Client = HttpApiClient.ForApi<typeof api>

const client = Effect.suspend(() => HttpApiClient.make(api, {
  baseUrl: window.location.origin,
  // The desk routes require a JSON content type even on writes without a payload.
  transformClient: HttpClient.mapRequest(HttpClientRequest.setHeader("content-type", "application/json")),
})).pipe(Effect.provide(FetchHttpClient.layer))

function write<A, E>(operation: (api: Client) => Effect.Effect<A, E>): Promise<A> {
  return Effect.runPromise(client.pipe(
    Effect.flatMap(operation),
    Effect.mapError((error) => {
      const message = (error instanceof Error && error.message)
        || (error instanceof Refused ? `${error._tag}: ${error.reason}` : String(error))
      toast.add({ type: "error", title: message })
      return error
    }),
  ))
}

export const deskWrites = {
  decide: (input: Parameters<Client["reviews"]["decide"]>[0]) => write(({ reviews }) => reviews.decide(input)),
  comment: (input: Parameters<Client["reviews"]["comment"]>[0]) => write(({ reviews }) => reviews.comment(input)),
  saveMark: (input: Parameters<Client["reviews"]["saveMark"]>[0]) => write(({ reviews }) => reviews.saveMark(input)),
  editMark: (input: Parameters<Client["reviews"]["editMark"]>[0]) => write(({ reviews }) => reviews.editMark(input)),
  deleteMark: (input: Parameters<Client["reviews"]["deleteMark"]>[0]) => write(({ reviews }) => reviews.deleteMark(input)),
  setFrameResult: (input: Parameters<Client["reviews"]["setFrameResult"]>[0]) => write(({ reviews }) => reviews.setFrameResult(input)),
  finishBatch: (input: Parameters<Client["reviews"]["finishBatch"]>[0]) => write(({ reviews }) => reviews.finishBatch(input)),
  assign: (input: Parameters<Client["submissions"]["assign"]>[0]) => write(({ submissions }) => submissions.assign(input)),
}
