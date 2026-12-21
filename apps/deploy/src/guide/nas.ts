import { guideText } from "../i18n/index.ts"
import { sharePath } from "../dsm/apis.ts"
import type { NasConfig } from "../config/nas-config.ts"
import { config } from "../settings.ts"
import type { Guide } from "./print.ts"

const share = (folder: string) => folder.split("/").slice(0, 3).join("/")
const volume = (folder: string) => /^\/volume(\d+)/.exec(folder)?.[1] ?? "1"

const permissionSteps = (folder: string, account: string) => [
  guideText("permissions", sharePath(folder)),
  guideText("inherit"),
  guideText("restrict", account, account),
  guideText("save"),
  guideText("inspect", account),
]

// The project folder holds the settings and the secrets: only the deploying administrator may reach it.
export const projectFolderGuide = (folder: string, account: string, missing: boolean, shareMissing: boolean): Guide => ({
  title: missing ? guideText("createFolder", folder, account) : guideText("checkFolder", folder),
  steps: [
    ...(shareMissing
      ? [guideText("createShare", sharePath(share(folder)).slice(1), volume(folder), volume(folder), account)]
      : []),
    ...(missing
      ? [guideText("createPath", sharePath(share(folder)), sharePath(folder))]
      : []),
    ...permissionSteps(folder, account),
  ],
})

// The app runs as APP_USER: the DSM user gives it its own user and group ID.
export const appUserGuide = (user: string): Guide => ({
  title: guideText("appUser", user),
  steps: [
    guideText("createUser", user),
    guideText("restrictUser"),
    guideText("task", user, user),
    guideText("runTask", user),
    guideText("deleteTask"),
  ],
  note: guideText("confirmIds"),
})

// The restic password is shown once, when it is created: without it the backup cannot be restored elsewhere.
export const resticGuide = (settings: NasConfig, password: string): Guide => ({
  title: guideText("restic"),
  steps: [
    guideText("storePassword", settings.PROJECT_NAME, password),
    guideText("backupCopy", settings.NAS_DIR, config.output.resticEnv, settings.BACKUP_DIR),
  ],
})
