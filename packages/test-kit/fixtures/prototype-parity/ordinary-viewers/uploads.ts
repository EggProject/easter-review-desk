import { Struct } from "effect"
import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { queueUploads, samples, seedQueue } from "../shell-navigation/uploads.ts"

type Upload = Awaited<ReturnType<typeof queueUploads>>[number]

/** The upload contract takes the marker number and target but no server-assigned ID. */
export function agentMarkers(markers: readonly Marker[]) {
  return markers.filter(({ author }) => author === "agent").map((marker) => Struct.omit(marker, ["id"]))
}

/** The shared prototype upload omits the agent marks, so the viewer starts on the smallest width. Seed them here. */
export async function viewerUploads(reviews: Awaited<ReturnType<typeof samples>>["reviews"]): Promise<Upload[]> {
  return (await queueUploads(reviews)).map((upload) => ({
    ...upload, meta: { ...upload.meta, markers: agentMarkers(upload.review.markers) },
  }))
}

export function seedViewers(url: string, uploads: readonly Upload[], submissions: readonly Submission[]) {
  return seedQueue(url, [...uploads], submissions)
}
