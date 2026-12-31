import { type UpgradeOperations } from "@easter-review-desk/deployment-settings/deployment-settings"
import { checkProject } from "./deploy/check.ts"
import { Dsm } from "./dsm/client.ts"
import { createFolders, downloadText, folderInfo, listNames, removeFile, uploadFile } from "./dsm/files.ts"
import { imagesPresent, importImages } from "./dsm/images.ts"
import { buildAndStart, createProject, findProject, projectStatus, stopProject, updateProject } from "./dsm/projects.ts"
import { login, logout, sessionExpired } from "./dsm/session.ts"
import { Reach } from "./tailnet/reach.ts"

export const upgradeChecks = {
  connect: Dsm.layer, login, logout, sessionExpired, endSession: Dsm.use(client => client.end),
  checkProject, createFolders, downloadText, folderInfo, listNames, removeFile, uploadFile,
  imagesPresent, importImages, buildAndStart, createProject, findProject, projectStatus, stopProject, updateProject,
  reachable: (url: string) => Reach.use(probe => probe.reachable(url)),
} satisfies UpgradeOperations<Dsm, Reach>

export { waitFor } from "./deploy/wait.ts"
export { ExtraCertificates } from "./dsm/client.ts"
export { DsmRefused, LoginRefused } from "./dsm/errors.ts"
export { hasProjects, isList } from "./dsm/projects.ts"
export { Reach } from "./tailnet/reach.ts"
