# syntax=docker/dockerfile:1
# check=skip=InvalidDefaultArgInFrom
# The Review Desk app image: the server, the built web app and their runtime dependencies.
# Build from the repository root; the deployment values come from the env file:
#   docker buildx build --platform <PLATFORM> --build-arg BUN_IMAGE=<BUN_IMAGE> \
#     -f apps/deploy/docker/Dockerfile --load -t <APP_IMAGE>:<tag> .
ARG BUN_IMAGE

# Both installs need the deployment and test workspace manifests. Their sources stay outside the context.
# The web app and the frame bootstrap are platform independent, so they build on the build machine.
# CI runs the same build:application script. Only the test bundles of the web package's build script are left out.
FROM --platform=$BUILDPLATFORM ${BUN_IMAGE} AS build
WORKDIR /src
COPY . .
RUN lock="$(sha256sum bun.lock)" \
 && bun install --frozen-lockfile --ignore-scripts \
 && test "$lock" = "$(sha256sum bun.lock)" \
 && bun run --cwd apps/web build:application \
 && bun run --cwd packages/hyper-transport build

# The dependencies of the target platform (sharp ships one native package per CPU).
FROM --platform=$BUILDPLATFORM ${BUN_IMAGE} AS deps
ARG TARGETARCH
WORKDIR /src
COPY . .
RUN lock="$(sha256sum bun.lock)" \
 && case "$TARGETARCH" in \
      amd64) cpu=x64 ;; \
      arm64) cpu=arm64 ;; \
      *) echo "Unsupported platform: $TARGETARCH" >&2; exit 1 ;; \
    esac \
 && bun install --frozen-lockfile --ignore-scripts --filter ./ --filter @easter-review-desk/server --os=linux --cpu="$cpu" \
 && test "$lock" = "$(sha256sum bun.lock)"

FROM ${BUN_IMAGE} AS runtime
WORKDIR /app
COPY --from=deps /src/package.json ./package.json
COPY --from=deps /src/node_modules ./node_modules
COPY --from=deps /src/vendor ./vendor
COPY --from=deps /src/apps/server/node_modules ./apps/server/node_modules
COPY --from=deps /src/packages/storage/node_modules ./packages/storage/node_modules
COPY --from=deps /src/packages/identity/node_modules ./packages/identity/node_modules
COPY --from=deps /src/packages/submission-access/node_modules ./packages/submission-access/node_modules
COPY --from=deps /src/packages/event-delivery/node_modules ./packages/event-delivery/node_modules
COPY --from=deps /src/packages/hyper-transport/node_modules ./packages/hyper-transport/node_modules
COPY --from=deps /src/packages/review-operations/node_modules ./packages/review-operations/node_modules
COPY --from=deps /src/packages/domain-schemas/node_modules ./packages/domain-schemas/node_modules
COPY --from=deps /src/packages/http-contract/node_modules ./packages/http-contract/node_modules
COPY --from=deps /src/packages/frame-messages/node_modules ./packages/frame-messages/node_modules
COPY --from=deps /src/packages/extension-messages/node_modules ./packages/extension-messages/node_modules
COPY --from=deps /src/packages/mcp-contract/node_modules ./packages/mcp-contract/node_modules
COPY --from=deps /src/packages/mark-anchor/node_modules ./packages/mark-anchor/node_modules
COPY --from=deps /src/packages/mark-drawing/node_modules ./packages/mark-drawing/node_modules
COPY --from=deps /src/packages/mark-target/node_modules ./packages/mark-target/node_modules
COPY --from=deps /src/packages/theme-registry/node_modules ./packages/theme-registry/node_modules
COPY --from=deps /src/apps/server/package.json /src/apps/server/config.json ./apps/server/
COPY --from=deps /src/apps/server/src ./apps/server/src
COPY --from=build /src/packages/hyper-transport/dist/html ./packages/hyper-transport/dist/html
COPY --from=build /src/apps/web/dist ./apps/web/dist
COPY --from=deps /src/packages/storage/package.json ./packages/storage/
COPY --from=deps /src/packages/storage/src ./packages/storage/src
COPY --from=deps /src/packages/identity/package.json ./packages/identity/
COPY --from=deps /src/packages/identity/src ./packages/identity/src
COPY --from=deps /src/packages/submission-access/package.json ./packages/submission-access/
COPY --from=deps /src/packages/submission-access/src ./packages/submission-access/src
COPY --from=deps /src/packages/event-delivery/package.json ./packages/event-delivery/
COPY --from=deps /src/packages/hyper-transport/package.json ./packages/hyper-transport/
COPY --from=deps /src/packages/event-delivery/src ./packages/event-delivery/src
COPY --from=deps /src/packages/hyper-transport/src ./packages/hyper-transport/src
COPY --from=deps /src/packages/review-operations/package.json ./packages/review-operations/
COPY --from=deps /src/packages/review-operations/src ./packages/review-operations/src
COPY --from=deps /src/packages/contract/openapi.json ./packages/contract/openapi.json
COPY --from=deps /src/packages/domain-schemas/package.json /src/packages/domain-schemas/config.json ./packages/domain-schemas/
COPY --from=deps /src/packages/domain-schemas/src ./packages/domain-schemas/src
COPY --from=deps /src/packages/http-contract/package.json ./packages/http-contract/
COPY --from=deps /src/packages/http-contract/src ./packages/http-contract/src
COPY --from=deps /src/packages/frame-messages/package.json ./packages/frame-messages/
COPY --from=deps /src/packages/frame-messages/src ./packages/frame-messages/src
COPY --from=deps /src/packages/extension-messages/package.json ./packages/extension-messages/
COPY --from=deps /src/packages/extension-messages/src ./packages/extension-messages/src
COPY --from=deps /src/packages/mcp-contract/package.json ./packages/mcp-contract/
COPY --from=deps /src/packages/mcp-contract/src ./packages/mcp-contract/src
COPY --from=deps /src/packages/mark-anchor/package.json ./packages/mark-anchor/
COPY --from=deps /src/packages/mark-anchor/src ./packages/mark-anchor/src
COPY --from=deps /src/packages/mark-drawing/package.json /src/packages/mark-drawing/config.json ./packages/mark-drawing/
COPY --from=deps /src/packages/mark-drawing/src ./packages/mark-drawing/src
COPY --from=deps /src/packages/mark-target/package.json ./packages/mark-target/
COPY --from=deps /src/packages/mark-target/src ./packages/mark-target/src
COPY --from=deps /src/packages/theme-registry/package.json /src/packages/theme-registry/config.json ./packages/theme-registry/
COPY --from=deps /src/packages/theme-registry/src ./packages/theme-registry/src
# The image never runs as root. Compose replaces this user with PUID:PGID.
USER bun
CMD ["bun", "apps/server/src/main.ts"]
