const harness = [
  ".github/workflows/ci.yml",
  ".github/scripts/browser/",
  "scripts/browser/",
  "packages/test-kit/playwright.config.ts",
  "packages/test-kit/package.json",
  "package.json",
  "bun.lock",
]

const server = ["apps/server/src/", "apps/server/package.json", "packages/contract/", "packages/test-kit/src/effect/"]
const product = ["packages/contract/", "packages/mark-engine/"]
const service = "packages/test-kit/src/browser/service.ts"
const staticServer = "packages/test-kit/src/browser/static-server.ts"
const extensionLoader = "packages/test-kit/src/browser/extension-loader.ts"
const driver = "packages/test-kit/browser/chrome-driver/"
const driverGoldens = "packages/test-kit/goldens/chrome-driver/"
const cart = "docs/prototype/src/lib/sample-html.ts"
const shellReference = [
  "docs/prototype/components.json",
  "docs/prototype/src/App.tsx",
  "docs/prototype/src/components/app-sidebar.tsx",
  "docs/prototype/src/components/ui/",
  "docs/prototype/src/hooks/use-mobile.ts",
  "tsconfig.base.json",
  "scripts/quality/empty.ts",
]

export const browserTasks = {
  "ci-browser-smoke": [driver, driverGoldens, cart, staticServer, extensionLoader],
  "chrome-driver": [driverGoldens, cart, staticServer, extensionLoader],
  "app-shell": [...product, ...shellReference, "apps/web/", "packages/test-kit/fixtures/prototype/", service],
  "extension-capture": [...product, "docs/extension/product/", staticServer, extensionLoader],
  "image-crops": [...server, "apps/server/test/media/images/", service],
  "intake-observation": [...server, "apps/server/test/reviews/intake/", service],
  "lifecycle-observation": [...server, "apps/server/test/reviews/lifecycle/", service],
  "media-http": [...server, "apps/server/test/http/media/", "docs/prototype/src/assets/samples/skeleton-load.mp4", service],
}

function matches(path: string, input: string): boolean {
  return input.endsWith("/") ? path.startsWith(input) : path === input
}

export function browserInputs(task: string, inputs: readonly string[], paths: readonly string[]): string[] {
  const taskInputs = [...harness, `packages/test-kit/browser/${task}/`, `packages/test-kit/goldens/${task}/`, ...inputs]
  return paths.filter((path) => taskInputs.some((input) => matches(path, input)))
}
