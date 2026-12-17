# syntax=docker/dockerfile:1
#
# Model Lab — one container: Next.js server + native runner + headless Chromium.
#
# Node and Chromium are pinned separately. Wolfi supplies the glibc runtime,
# browser libraries and fonts. Keep the APK database and package SBOMs intact.
#
#   docker build -t model-lab .
#   docker run --rm -p 127.0.0.1:3000:3000 -v model-lab-data:/data \
#     -e MODEL_LAB_MOCK_PROVIDERS=1 -e MODEL_LAB_READ_ONLY=1 model-lab
#
# See docs/DEPLOY.md for the two deployment profiles.

# Official multi-platform indexes resolved 2026-12-17. Recheck the Linux
# image, its package inventory and its security advisories on each refresh.
FROM cgr.dev/chainguard/wolfi-base@sha256:349d1adbd25aa286f696c7b98fecf82e61949dffb6bc10f408958125ef678464 AS wolfi

# The distro's Expat 2.11.0 still lacks upstream PR 1537. Build the patched
# source here and run its tests before packaging. Keep compilers out of runtime.
FROM wolfi AS expat-build
RUN apk add --no-cache build-base cmake patch xz bash
WORKDIR /build
ADD --checksum=sha256:61e7614b602201c28a189dafee78f5bceaee192bbde46a930752ff09cf5542fa https://github.com/libexpat/libexpat/releases/download/R_2_11_0/expat-2.11.0.tar.xz /build/
ADD --checksum=sha256:55350bc82eeb09b0626bda68f590ebdeafc271b064b947e7cbd40e4924df2351 https://github.com/libexpat/libexpat/commit/ae1ada35c87169f48202ac37b007c27c92cc5a61.patch /build/1537.patch
COPY scripts/container/ ./
RUN --network=none sh build-package.sh

# abuild emits a standard APK with origin expat and its shared-library metadata.
# Only the package and the ephemeral public key cross this stage boundary.
FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e AS expat-package
RUN apk add --no-cache abuild openssl
WORKDIR /pack/expat
COPY scripts/container/APKBUILD ./
COPY --from=expat-build /package/ /input/
RUN --network=none --mount=type=tmpfs,target=/tmp \
    export PACKAGER_PRIVKEY=/tmp/model-lab.rsa REPODEST=/tmp/packages \
  && openssl genrsa -out "$PACKAGER_PRIVKEY" 3072 \
  && openssl rsa -in "$PACKAGER_PRIVKEY" -pubout -out "$PACKAGER_PRIVKEY.pub" \
  && abuild -F rootpkg \
  && mkdir /out \
  && cp /tmp/packages/pack/x86_64/libexpat1-*.apk "$PACKAGER_PRIVKEY.pub" /out/

FROM node:22-trixie-slim@sha256:8aab0e10f343ab58893adc2250a47ec2bd1d3bf0d255e2d971a3045abbaea4e1 AS base
ENV CI=true \
    NEXT_TELEMETRY_DISABLED=1 \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    COREPACK_HOME=/opt/corepack \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN corepack enable
WORKDIR /app

# ---------------------------------------------------------------------------
FROM base AS build
# Manifests first so the install layer survives source-only changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/web/package.json apps/web/
COPY packages/schemas/package.json packages/schemas/
COPY packages/store/package.json packages/store/
COPY runners/build-arena/package.json runners/build-arena/
RUN pnpm install --frozen-lockfile
COPY . .
# The build never talks to a provider: keys are absent and mocks are forced.
RUN MODEL_LAB_MOCK_PROVIDERS=1 MODEL_LAB_STORE=memory pnpm build
# pnpm prune does not recursively prune workspaces. Reinstall the production
# graph from the verified build store, preserving workspace links and the CLI.
# This happens before runtime COPY: dev packages never enter published layers.
# tsx runs the source CLI; TypeScript loads next.config.ts at server startup.
RUN rm -rf node_modules apps/web/node_modules packages/schemas/node_modules \
    packages/store/node_modules runners/build-arena/node_modules \
  && pnpm install --prod --frozen-lockfile --offline
# No route uses next/image. Check the built config, then remove unused native
# decoders before COPY so their binaries never enter any runtime image layer.
RUN node scripts/remove_unused_image_optimizer.mjs

# Download only the hash-checked headless shell. The final image needs no
# package managers for Node, Playwright installers, or display server.
RUN pnpm browser:install

# ---------------------------------------------------------------------------
FROM wolfi AS runtime
ARG MODEL_LAB_SOURCE_REVISION=
ARG MODEL_LAB_SOURCE_DIRTY=1
ARG MODEL_LAB_SOURCE_URL=https://github.com/hugosmoreira/model-lab
LABEL org.opencontainers.image.source=$MODEL_LAB_SOURCE_URL \
    org.opencontainers.image.revision=$MODEL_LAB_SOURCE_REVISION \
    org.opencontainers.image.licenses=MIT
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    MODEL_LAB_DATA_DIR=/data \
    MODEL_LAB_STORE=sqlite \
    MODEL_LAB_SQLITE_PATH=/data/model-lab.db \
    MODEL_LAB_SOURCE_REVISION=$MODEL_LAB_SOURCE_REVISION \
    MODEL_LAB_SOURCE_DIRTY=$MODEL_LAB_SOURCE_DIRTY
# Install the local APK offline with its own key directory. Subsequent online
# operations trust only the distribution keys. Explicitly select the maintained
# libxml2.so.16 provider instead of the older compatibility package.
RUN --network=none --mount=from=expat-package,source=/out,target=/expat \
  apk --no-network --keys-dir /expat add /expat/libexpat1-2.11.0_p1-r0.apk
RUN apk --no-cache upgrade \
  && apk add --no-cache libstdc++ ca-certificates-bundle libnss libatk-bridge-2.0 \
    libx11-6 libxi6 libxrender1 libxcomposite libxdamage libxfixes libxrandr \
    libxkbcommon libdrm-libs mesa-gbm 'libxml2-16>=2.15.4' alsa-lib pango cairo libudev \
    fontconfig font-liberation font-noto-emoji font-wqy-zenhei font-noto-arabic \
    font-noto-thai font-noto-devanagari font-noto-hebrew \
  && addgroup -g 1000 node && adduser -D -u 1000 -G node node \
  && rmdir /usr/man \
  && find /usr -xdev -type f \( -perm -4000 -o -perm -2000 \) -exec chmod a-s {} +
RUN --network=none --mount=from=expat-build,source=/out,target=/verify \
  sha256sum -c /verify/library.sha256 && timeout 10 /verify/verify-expat

COPY --from=base /usr/local/bin/node /usr/local/bin/node
COPY --from=base /usr/local/LICENSE /usr/local/LICENSE
COPY --from=build /ms-playwright/ /ms-playwright/
COPY --from=build /app /app
COPY --chmod=0555 scripts/model-lab-container /usr/local/bin/model-lab
RUN mkdir -p /data /app/apps/web/.next/cache \
  && chown node:node /data /app/apps/web/.next/cache
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health/store').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Start Node directly so signals reach the server and startup needs no package
# manager download. Published deployments should also pass Docker's --init.
# Next's TypeScript config loader resolves local imports from the app cwd.
WORKDIR /app/apps/web
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0"]
