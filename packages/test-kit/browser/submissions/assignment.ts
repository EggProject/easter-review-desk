import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"

export function assignmentUrl(url: string, id: string) {
  return url + submissionsRoutes.assign.replace(":submissionId", encodeURIComponent(id))
}
