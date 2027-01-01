import type { ServerRequest } from "../config/server.ts"
import { register as registerSession } from "../session/register.ts"
import { register as registerSkill } from "../skill/register.ts"
import type { McpServer } from "@modelcontextprotocol/server"
import { registerTasks } from "../tasks/receiver.ts"
import { registerDecisionsSearch } from "../tools/decisions-search/register.ts"
import { registerReviewAnnotate } from "../tools/review-annotate/register.ts"
import { registerReviewFollow } from "../tools/review-follow/register.ts"
import { registerReviewGet } from "../tools/review-get/register.ts"
import { registerReviewSend } from "../tools/review-send/register.ts"
import { registerReviewWithdraw } from "../tools/review-withdraw/register.ts"
import { registerSubmissionAssign } from "../tools/submission-assign/register.ts"
import { registerSubmissionsList } from "../tools/submissions-list/register.ts"

export function register(server: McpServer, request: ServerRequest, desk: string, skillUri: string) {
  registerSession(server, request)
  registerSkill(server, skillUri)
  registerReviewSend(server, desk, request)
  registerReviewGet(server, request)
  registerReviewFollow(server, request)
  registerReviewAnnotate(server, request)
  registerReviewWithdraw(server, request)
  registerDecisionsSearch(server, request)
  registerSubmissionsList(server, request)
  registerSubmissionAssign(server, request)
  registerTasks(server, request)
}
