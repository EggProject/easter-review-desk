import type { Effect, Layer, Option, Scope } from "effect"
import type { ChildProcessSpawner } from "effect/process"
import type { ComposeModel } from "../compose/model.ts"
import type { NasConfig } from "../config/nas-config.ts"
import type { NasKey } from "../config/nas-fields.ts"
import type { Deployment } from "../paths.ts"
import type { Settings } from "../settings.ts"
import type { Prompt } from "../terminal/prompt.ts"
import type { Report } from "../terminal/report.ts"

export interface NasPackage {
  readonly images: readonly string[]
  readonly archive: string
  readonly compose: string
  readonly model: ComposeModel
  readonly files: { readonly serveDesk: string; readonly serveHtml: string; readonly settings: string }
}

type Failure = Error & { readonly _tag: string }
type Build<Value> = Effect.Effect<Value, Failure, ChildProcessSpawner.ChildProcessSpawner | Report>

export interface LocalBuilder {
  readonly acquireBuild: (images: readonly string[]) => Build<string>
  readonly releaseBuild: (images: readonly string[], builder: string) => Build<void>
}

export interface ImageOperations {
  readonly workFolder: Effect.Effect<string, Failure, Deployment | Report | Scope.Scope>
  readonly preparePackage: (settings: NasConfig, folder: string) => Effect.Effect<NasPackage, Failure,
    Deployment | Report | ChildProcessSpawner.ChildProcessSpawner>
  readonly createMissingSecrets: (config: Settings, folder: string, present: readonly string[]) => Effect.Effect<{
    readonly files: readonly string[]
    readonly resticPassword: Option.Option<string>
  }, Failure>
}

type Remote<Value, Session> = Effect.Effect<Value, Failure, Session | Report | Deployment>

export interface FolderOperations<Session> {
  readonly folderInfo: (folder: string) => Remote<Option.Option<{
    readonly owner: { readonly user: string }
    readonly perm: { readonly is_acl_mode: boolean; readonly posix: number }
  }>, Session>
  readonly downloadText: (path: string) => Remote<string, Session>
  readonly listNames: (folder: string) => Remote<readonly string[], Session>
}

export interface UpgradeOperations<Session, Probe> extends FolderOperations<Session> {
  readonly connect: (target: { readonly origin: string; readonly tls: BunFetchRequestInitTLS }) => Layer.Layer<Session, never, Deployment>
  readonly login: (where: string, previous?: string) => Remote<string, Session | Prompt>
  readonly logout: Effect.Effect<void, never, Session | Deployment>
  readonly endSession: Effect.Effect<void, never, Session>
  readonly sessionExpired: (error: Failure) => boolean
  readonly checkProject: (folder: string, account: string, known: ReadonlyMap<NasKey, string>) => Remote<void, Session>
  readonly createFolders: (folders: readonly string[]) => Remote<void, Session>
  readonly uploadFile: (file: string, folder: string, overwrite?: boolean) => Remote<void, Session>
  readonly removeFile: (path: string) => Remote<unknown, Session>
  readonly imagesPresent: (images: readonly string[]) => Remote<boolean, Session>
  readonly importImages: (archive: string, images: readonly string[]) => Remote<void, Session>
  readonly findProject: (name: string) => Remote<Option.Option<string>, Session>
  readonly projectStatus: (id: string) => Remote<string, Session>
  readonly createProject: (name: string, path: string, compose: string) => Remote<string, Session>
  readonly stopProject: (id: string) => Remote<void, Session>
  readonly updateProject: (id: string, compose: string) => Remote<void, Session>
  readonly buildAndStart: (id: string) => Remote<void, Session>
  readonly reachable: (url: string) => Effect.Effect<boolean, never, Probe>
}
