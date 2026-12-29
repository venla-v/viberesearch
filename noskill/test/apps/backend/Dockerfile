# Build from the repository root:  docker build -f apps/backend/Dockerfile -t gym-log-backend .
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/backend/package.json apps/backend/
COPY apps/mobile/package.json apps/mobile/
RUN npm ci -w @gym/backend -w @gym/core --include-workspace-root --ignore-scripts
COPY packages/core packages/core
COPY apps/backend apps/backend
RUN npm run build -w @gym/backend

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/backend/package.json apps/backend/
COPY apps/mobile/package.json apps/mobile/
RUN npm ci -w @gym/backend --omit=dev --ignore-scripts

FROM node:24-alpine
ENV NODE_ENV=production APP_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/apps/backend/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "dist/server.js"]
