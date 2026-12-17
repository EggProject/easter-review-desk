import { register as registerSession } from "../session/register.ts"
import { register as registerSkill } from "../skill/register.ts"
import type { FeatureRegistration } from "../stdio/entry.ts"
import { registerTasks } from "../tasks/receiver.ts"
import { registerDecisionsSearch } from "../tools/decisions-search/register.ts"
import { registerDeskOpen } from "../tools/desk-open/register.ts"
import { registerReviewAnnotate } from "../tools/review-annotate/register.ts"
import { registerReviewFollow } from "../tools/review-follow/register.ts"
import { registerReviewGet } from "../tools/review-get/register.ts"
import { registerReviewSend } from "../tools/review-send/register.ts"
import { registerReviewWithdraw } from "../tools/review-withdraw/register.ts"
import { registerSubmissionAssign } from "../tools/submission-assign/register.ts"
import { registerSubmissionsList } from "../tools/submissions-list/register.ts"
import { windowOptions } from "./window.ts"

export const register: FeatureRegistration = async (server, request) => {
  await registerSession(server, request)
  await registerSkill(server)
  const window = windowOptions(process.argv.slice(2))
  registerReviewSend(server, window, request)
  registerReviewGet(server, request)
  registerReviewFollow(server, request)
  registerReviewAnnotate(server, request)
  registerReviewWithdraw(server, request)
  registerDecisionsSearch(server, request)
  registerDeskOpen(server, window, request)
  registerSubmissionsList(server, request)
  registerSubmissionAssign(server, request)
  registerTasks(server, request)
}
