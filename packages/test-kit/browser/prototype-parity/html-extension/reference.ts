import { fileURLToPath } from "node:url"
import { startStaticServer } from "../../../src/browser/static-server.ts"

const prototype = new URL("../../../../../docs/artifact/site/proto/", import.meta.url)

// The extension content script matches http and https pages only, so the capture bridge needs the
// unchanged prototype on a loopback origin instead of its file URL.
export const servePrototype = () => startStaticServer(fileURLToPath(prototype))

export const prototypeFile = (key: string) => new URL(`index.html?review=${key}`, prototype).href

export const prototypeAt = (origin: string, key: string) => `${origin}/?review=${key}`
