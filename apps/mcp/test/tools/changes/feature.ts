import type { FeatureRegistration } from "../../../src/stdio/entry.ts"
import { registerReviewAnnotate } from "../../../src/tools/review-annotate/register.ts"
import { registerReviewWithdraw } from "../../../src/tools/review-withdraw/register.ts"

export const register: FeatureRegistration = (server) => {
  registerReviewAnnotate(server)
  registerReviewWithdraw(server)
}
