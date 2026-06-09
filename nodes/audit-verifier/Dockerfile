FROM node:22-bookworm-slim
WORKDIR /app
COPY . .
RUN npm ci --workspaces --include-workspace-root
CMD ["npx", "tsx", "nodes/audit-verifier/src/main.ts"]
