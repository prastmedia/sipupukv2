FROM node:22-bookworm-slim AS build
WORKDIR /app

COPY package.json ./
RUN npm install

COPY . .
ARG VITE_APP_VERSION=development
ENV VITE_APP_VERSION=${VITE_APP_VERSION}
RUN npm run build
RUN npm prune --omit=dev

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.ts ./server.ts
COPY --from=build /app/src/server/mariaDbBackend.ts ./src/server/mariaDbBackend.ts
COPY --from=build /app/src/server/tenantContext.ts ./src/server/tenantContext.ts
COPY --from=build /app/src/server/authBackend.ts ./src/server/authBackend.ts
COPY --from=build /app/src/utils/compactCodec.ts ./src/utils/compactCodec.ts
COPY --from=build /app/src/types ./src/types

EXPOSE 3000
CMD ["npm", "start"]
