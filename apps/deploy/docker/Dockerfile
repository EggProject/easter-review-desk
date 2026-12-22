# syntax=docker/dockerfile:1
# check=skip=InvalidDefaultArgInFrom
# The Review Desk app image: the server, the built web app and their runtime dependencies.
# Build from the repository root; the deployment values come from the env file:
#   docker buildx build --platform <PLATFORM> --build-arg BUN_IMAGE=<BUN_IMAGE> \
#     -f apps/deploy/docker/Dockerfile --load -t <APP_IMAGE>:<tag> .
ARG BUN_IMAGE

# The web app and the frame bootstrap are platform independent, so they build on the build machine.
# Only the product Vite build runs here; the test bundles of the web package's build script do not.
FROM --platform=$BUILDPLATFORM ${BUN_IMAGE} AS build
WORKDIR /src
COPY . .
RUN bun install --frozen-lockfile --ignore-scripts \
 && cd apps/web && bun node_modules/vite/bin/vite.js build --logLevel warn && cd ../.. \
 && bun run --cwd apps/server build-frame.ts

# The dependencies of the target platform (sharp ships one native package per CPU).
FROM --platform=$BUILDPLATFORM ${BUN_IMAGE} AS deps
ARG TARGETARCH
WORKDIR /src
COPY . .
RUN case "$TARGETARCH" in \
      amd64) cpu=x64 ;; \
      arm64) cpu=arm64 ;; \
      *) echo "Unsupported platform: $TARGETARCH" >&2; exit 1 ;; \
    esac \
 && bun install --frozen-lockfile --ignore-scripts --filter ./ --filter @easter-review-desk/server --os=linux --cpu="$cpu"

FROM ${BUN_IMAGE} AS runtime
WORKDIR /app
COPY --from=deps /src/package.json ./package.json
COPY --from=deps /src/node_modules ./node_modules
COPY --from=deps /src/apps/server/node_modules ./apps/server/node_modules
COPY --from=deps /src/packages/contract/node_modules ./packages/contract/node_modules
COPY --from=deps /src/packages/mark-engine/node_modules ./packages/mark-engine/node_modules
COPY --from=deps /src/packages/theme/node_modules ./packages/theme/node_modules
COPY --from=deps /src/apps/server/package.json /src/apps/server/config.json ./apps/server/
COPY --from=deps /src/apps/server/src ./apps/server/src
COPY --from=build /src/apps/server/dist/html ./apps/server/dist/html
COPY --from=build /src/apps/web/dist ./apps/web/dist
COPY --from=deps /src/packages/contract/package.json /src/packages/contract/config.json /src/packages/contract/openapi.json ./packages/contract/
COPY --from=deps /src/packages/contract/src ./packages/contract/src
COPY --from=deps /src/packages/mark-engine/package.json /src/packages/mark-engine/config.json ./packages/mark-engine/
COPY --from=deps /src/packages/mark-engine/src ./packages/mark-engine/src
COPY --from=deps /src/packages/theme/package.json /src/packages/theme/config.json ./packages/theme/
COPY --from=deps /src/packages/theme/src ./packages/theme/src
# The image never runs as root. Compose replaces this user with PUID:PGID.
USER bun
CMD ["bun", "apps/server/src/main.ts"]
