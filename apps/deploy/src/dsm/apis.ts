// The DSM Web API names and versions. SYNO.Docker.* is undocumented; the versions follow the working installers.
export const apis = {
  auth: { api: "SYNO.API.Auth", version: 6 },
  createFolder: { api: "SYNO.FileStation.CreateFolder", version: 2 },
  upload: { api: "SYNO.FileStation.Upload", version: 2 },
  list: { api: "SYNO.FileStation.List", version: 2 },
  remove: { api: "SYNO.FileStation.Delete", version: 2 },
  download: { api: "SYNO.FileStation.Download", version: 2 },
  image: { api: "SYNO.Docker.Image", version: 1 },
  project: { api: "SYNO.Docker.Project", version: 1 },
}

export type Api = (typeof apis)[keyof typeof apis]

// File Station and Container Manager take share-relative paths: /volume1/docker/x is /docker/x.
export const sharePath = (path: string) => path.replace(/^\/volume\d+/, "")
