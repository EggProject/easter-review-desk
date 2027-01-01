import type { Comment } from "@easter-review-desk/domain-schemas/review"
import type { CommentRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { DateTime, Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { writeTransaction } from "../../write-transaction.ts"
import { readItem } from "./item.ts"

export const commentId = (reviewId: string, n: number) => `c-${reviewId}-${String(n)}`

export const comment = Effect.fnUntraced(function* (reviewId: string, { author, text }: CommentRequest) {
  const sql = yield* SqlClient.SqlClient
  return yield* writeTransaction(sql, Effect.gen(function* () {
    yield* readItem(reviewId)
    const at = DateTime.formatIso(yield* DateTime.now)
    const [row] = yield* sql`
      INSERT INTO review_comment (review_id, n, author, text, at)
      SELECT ${reviewId}, COALESCE(MAX(n), 0) + 1, ${author}, ${text}, ${at}
      FROM review_comment WHERE review_id = ${reviewId}
      RETURNING n
    `
    const { n } = Schema.decodeUnknownSync(Schema.Struct({ n: Schema.Int }))(row)
    return { id: commentId(reviewId, n), author, text, at } satisfies Comment
  }))
})
