import { config } from "@easter-review-desk/browser-harness/config"
import { defineConfig } from "vitest/config"

// The Docker checks start real containers. They are *.docker.ts files, so only test:docker includes them.
const docker = process.env.REVIEW_DESK_DOCKER_TESTS === "1"

export default defineConfig({
  test: {
    maxWorkers: config.vitestWorkers,
    setupFiles: ["./test/support/temporary.ts"],
    // A Docker check waits for the containers themselves (compose --wait, the backup log); 0 disables the runner's timer.
    ...(docker ? { include: ["test/docker/**/*.docker.ts"], testTimeout: 0, hookTimeout: 0 } : {}),
    deps: {
      optimizer: {
        ssr: { enabled: true, include: ["effect"] },
      },
    },
  },
})
