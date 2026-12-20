import { submissionsRoutes } from "@easter-review-desk-mcp/contract/http/submissions/group"

export function assignmentUrl(url: string, id: string) {
  return url + submissionsRoutes.assign.replace(":submissionId", encodeURIComponent(id))
}
