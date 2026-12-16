import type { FeatureRegistration } from "../../../src/stdio/entry.ts"
import { registerSubmissionAssign } from "../../../src/tools/submission-assign/register.ts"
import { registerSubmissionsList } from "../../../src/tools/submissions-list/register.ts"

export const register: FeatureRegistration = (server, request) => {
  registerSubmissionsList(server, request)
  registerSubmissionAssign(server, request)
}
