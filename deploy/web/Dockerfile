# Build context is the repository root:  docker build -f deploy/web/Dockerfile -t constructopx-web:<commit-sha> .
# Base images are pinned by digest (the multi-architecture index); the tag is kept for readers. Dependabot proposes updates.
# Tag: 22-alpine
FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498 AS build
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
FROM nginxinc/nginx-unprivileged:1.29-alpine@sha256:0c79d56aee561a1d81c63f00eee5fb5fe29279560cdc55e91425133104c7fbe6 AS runtime
ARG CONSTRUCTOPX_RELEASE_SHA=local
LABEL org.opencontainers.image.revision=${CONSTRUCTOPX_RELEASE_SHA} org.opencontainers.image.title="constructopx-web"
# A template: the image fills in CONSTRUCTOPX_UPSTREAM_PROXY (and nothing else) when the container starts.
COPY deploy/web/nginx.conf /etc/nginx/templates/default.conf.template
COPY deploy/web/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /repo/web/dist/web/browser /usr/share/nginx/html
ENV CONSTRUCTOPX_UPSTREAM_PROXY=127.0.0.1 NGINX_ENVSUBST_FILTER=^CONSTRUCTOPX_
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=5 CMD wget -qO- http://127.0.0.1:8080/version.json >/dev/null || exit 1
