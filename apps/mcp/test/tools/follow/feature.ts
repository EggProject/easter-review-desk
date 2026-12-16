import { registerTasks } from "../../../src/tasks/receiver.ts"
import type { FeatureRegistration } from "../../../src/stdio/entry.ts"
import { registerReviewFollow } from "../../../src/tools/review-follow/register.ts"
import { registerReviewGet } from "../../../src/tools/review-get/register.ts"

export const register: FeatureRegistration = (server, request) => {
  registerReviewGet(server, request)
  registerReviewFollow(server, request)
  registerTasks(server, request)
}
