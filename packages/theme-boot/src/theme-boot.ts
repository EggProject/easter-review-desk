import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { build, type Logger, type Plugin, type Rolldown } from "vite"
import { config } from "./config.ts"
import { splashStyles } from "./vite/splash.ts"

interface SplashBuild {
  readonly logLevel: "warn" | "info"
  readonly logger: Logger
  readonly onLog: NonNullable<Rolldown.InputOptions["onLog"]>
}

const splashEntry = fileURLToPath(new URL("./splash/main.ts", import.meta.url))
const splashSettings = fileURLToPath(new URL("./splash/settings.ts", import.meta.url))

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
async function buildSplashScript(options: SplashBuild) {
  const result = await build({
    configFile: false,
    logLevel: options.logLevel,
    customLogger: options.logger,
    plugins: [splashSources],
    build: {
      write: false,
      rolldownOptions: {
        input: splashEntry,
        // The settings arrive with quoted names, which have to change together with the others.
        output: { format: "iife", minify: { mangleProps: { include: new RegExp(`^(?:${splashNames.join("|")})$`), quoted: true } } },
        onLog: options.onLog,
      },
    },
  })
  const [script, ...others] = [result].flat().flatMap(bundle => "output" in bundle ? bundle.output : [])
  if (script?.type !== "chunk" || others.length) throw new Error("Expected one splash script")
  return script.code.trim()
}

export function splashPlugin(buildOptions: () => SplashBuild): Plugin {
  return {
    name: "review-desk-splash",
    transformIndexHtml: {
      order: "post",
      async handler(html) {
        // Only the application entry opts in. Other fixtures use the same build configuration.
        if (!html.includes("<!-- splash -->")) return
        const [overlay, colors, script] = await Promise.all([
          readFile(new URL("./splash.html", import.meta.url), "utf8"),
          readFile(splashStyles, "utf8"),
          buildSplashScript(buildOptions()),
        ])
        // A stylesheet in the head holds back the first picture. Behind the splash it holds back only the application.
        const stylesheet = /<link rel="stylesheet"[^>]*>/g
        const styles = html.match(stylesheet)?.join("") ?? ""
        const splashMarkup = overlay.replace("/* brand */", () => colors).replace("/* script */", () => script)
        return html.replace(stylesheet, "").replace("<!-- splash -->", () => splashMarkup + styles)
      },
    },
  }
}
