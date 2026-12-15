# Dev image for the web: Node + pnpm via corepack. The repo is bind-mounted; node_modules live in volumes.
FROM node:24-alpine
RUN corepack enable
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH npm_config_store_dir=/pnpm-store
WORKDIR /app
CMD ["sh", "-c", "pnpm install --frozen-lockfile --ignore-scripts --filter web... && pnpm --filter web dev --hostname 0.0.0.0"]
