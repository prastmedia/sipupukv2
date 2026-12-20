FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY bun.lock ./
RUN npm install
COPY . .
RUN npm run build
RUN npm prune --omit=dev

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.ts ./server.ts
COPY --from=build /app/api ./api
COPY --from=build /app/src/server ./src/server
COPY --from=build /app/src/utils ./src/utils
COPY --from=build /app/src/types ./src/types
EXPOSE 3000
CMD ["npm", "start"]
