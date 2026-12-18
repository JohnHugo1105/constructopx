# Build context is the repository root:  docker build -f deploy/web/Dockerfile -t constructopx-web:<commit-sha> .
# Base images are pinned by digest (the multi-architecture index); the tag is kept for readers. Dependabot proposes updates.
# Tag: 22-alpine
FROM node:25-alpine@sha256:bdf2cca6fe3dabd014ea60163eca3f0f7015fbd5c7ee1b0e9ccb4ced6eb02ef4 AS build
WORKDIR /repo/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build
# The version file is written here, where the user can write. The runtime image runs as an unprivileged user that can't write to
# the web root, so it only copies the finished folder.
ARG CONSTRUCTOPX_RELEASE_SHA=local
RUN printf '{"service":"constructopx-web","commit":"%s"}\n' "${CONSTRUCTOPX_RELEASE_SHA}" > dist/web/browser/version.json

# Tag: 1.29-alpine
FROM nginxinc/nginx-unprivileged:1.31-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e AS runtime
ARG CONSTRUCTOPX_RELEASE_SHA=local
LABEL org.opencontainers.image.revision=${CONSTRUCTOPX_RELEASE_SHA} org.opencontainers.image.title="constructopx-web"
# A template: the image fills in CONSTRUCTOPX_UPSTREAM_PROXY (and nothing else) when the container starts.
COPY deploy/web/nginx.conf /etc/nginx/templates/default.conf.template
COPY deploy/web/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /repo/web/dist/web/browser /usr/share/nginx/html
ENV CONSTRUCTOPX_UPSTREAM_PROXY=127.0.0.1 NGINX_ENVSUBST_FILTER=^CONSTRUCTOPX_
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=5 CMD wget -qO- http://127.0.0.1:8080/version.json >/dev/null || exit 1
