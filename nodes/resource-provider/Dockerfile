FROM node:22-bookworm-slim
WORKDIR /app
COPY . .
RUN npm ci --workspaces --include-workspace-root
EXPOSE 9100
CMD ["npx", "tsx", "nodes/resource-provider/src/main.ts"]
