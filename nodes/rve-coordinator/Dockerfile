FROM node:22-bookworm-slim
WORKDIR /app
COPY . .
RUN npm ci --workspaces --include-workspace-root
CMD ["npx", "tsx", "nodes/rve-coordinator/src/main.ts"]
