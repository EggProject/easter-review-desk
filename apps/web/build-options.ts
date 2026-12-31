// Validate the review settings before Vite can emit an unusable client.
import "@easter-review-desk/review-state/config"
import { themePlugin } from "@easter-review-desk/theme/vite/plugin"
import { splashStyles } from "@easter-review-desk/theme/vite/splash"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { build, createLogger, type ConfigEnv, type Plugin, type PluginOption, type UserConfig } from "vite"
import { viteWarningPolicy } from "../../scripts/warnings/vite.mts"
import { config } from "./src/config.ts"
import { webBuild } from "./src/build-options.ts"

const splashEntry = fileURLToPath(new URL("./src/splash/main.ts", import.meta.url))
const splashSettings = fileURLToPath(new URL("./src/splash/settings.ts", import.meta.url))

function createWarningPolicy() {
  const warningLogger = createLogger(config.build.logLevel)
  return viteWarningPolicy(warningLogger.warn.bind(warningLogger))
}

// What the splash script holds as text or as numbers. Neither shaders nor settings need anything at run time.
const splashSources: Plugin = {
  name: "review-desk-splash-sources",
  enforce: "pre",
  async load(id) {
    if (id === splashSettings) {
      return Object.entries(config.splash).map(([name, value]) => `export const ${name} = ${JSON.stringify(value)}`).join("\n")
    }
    if (!id.endsWith(".glsl")) return
    // The minifier leaves text alone, so the comments and spaces go here.
    const shader = (await readFile(id, "utf8")).replace(/\/\/.*/g, "").replace(/\s+/g, " ").replace(/ ?([=+\-*/<>?:,;(){}]) ?/g, "$1").trim()
    return { code: `export default ${JSON.stringify(shader)}`, moduleType: "js" }
  },
}

// The minifier shortens these property names of the splash, which it cannot tell from names of the browser by itself.
// A name that the splash also reads from the browser or gives to a shader never belongs here.
const splashNames = `
  acceleration amount area bend breakAlong center closeFist contact copyLine corner corners creased creases dent dented depth distances draw
  drive edgeAcross facets fingers flight grade halfHeight halfWidth halves handle heads hinges impact into isLost keepLengths leave lift
  locations markTorn members normals out plates point polygon positions pressKnuckles pull pullStrings radius radiusZ refreshPrint rest
  restPlaces ridge ridged ridges seconds segment shade shades shadows shake spin spinAfter squaredRadius squash stage strain takeOver tiles
  toughness triangles turned velocity wall weights yieldTo zoom
`.trim().split(/\s+/)

// One classic script, so the page needs no request for it and a worker can run the same text.
async function buildSplashScript() {
  const policy = createWarningPolicy()
  const result = await build({
    configFile: false,
    logLevel: config.build.logLevel,
    customLogger: policy.logger(createLogger(config.build.logLevel)),
    plugins: [splashSources],
    build: {
      write: false,
      rolldownOptions: {
        input: splashEntry,
        // The settings arrive with quoted names, which have to change together with the others.
        output: { format: "iife", minify: { mangleProps: { include: new RegExp(`^(?:${splashNames.join("|")})$`), quoted: true } } },
        onLog: policy.onLog,
      },
    },
  })
  const [script, ...others] = [result].flat().flatMap(bundle => "output" in bundle ? bundle.output : [])
  if (script?.type !== "chunk" || others.length) throw new Error("Expected one splash script")
  return script.code.trim()
}

const splash: Plugin = {
  name: "review-desk-splash",
  transformIndexHtml: {
    order: "post",
    async handler(html) {
      // Only the application entry opts in. Other fixtures use the same build configuration.
      if (!html.includes("<!-- splash -->")) return
      const [overlay, colors, script] = await Promise.all([
        readFile(new URL("./src/splash.html", import.meta.url), "utf8"),
        readFile(splashStyles, "utf8"),
        buildSplashScript(),
      ])
      // A stylesheet in the head holds back the first picture. Behind the splash it holds back only the application.
      const stylesheet = /<link rel="stylesheet"[^>]*>/g
      const styles = html.match(stylesheet)?.join("") ?? ""
      const splashMarkup = overlay.replace("/* brand */", () => colors).replace("/* script */", () => script)
      return html.replace(stylesheet, "").replace("<!-- splash -->", () => splashMarkup + styles)
    },
  },
}

export function webBuildConfig(command: ConfigEnv["command"], ...extensions: PluginOption[]): UserConfig {
  const plugins = [themePlugin({ boot: "inline", initialMode: config.theme }), splash, ...extensions]
  if (command !== "build") return { build: webBuild, plugins }

  const policy = createWarningPolicy()
  return {
    build: { rolldownOptions: { ...webBuild.rolldownOptions, onLog: policy.onLog } },
    customLogger: policy.logger(createLogger(config.build.logLevel)),
    plugins: [{
      name: "build-warning-logger",
      enforce: "pre",
      configResolved({ build }) {
        policy.usePluginWarnings(build.rolldownOptions)
      },
      config({ logLevel, clearScreen }) {
        return { customLogger: policy.logger(createLogger(logLevel, { allowClearScreen: clearScreen })) }
      },
    }, ...plugins],
  }
}
