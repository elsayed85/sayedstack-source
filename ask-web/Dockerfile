FROM node:26-alpine AS build
WORKDIR /app
ENV ASTRO_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG PUBLIC_SITE_URL=https://ask.sayedstack.com
ARG PUBLIC_ASK_API_URL=https://api.sayedstack.com/ask/v1
ARG PUBLIC_AUTH_ISSUER=https://auth.sayedstack.com
ENV PUBLIC_SITE_URL=${PUBLIC_SITE_URL} PUBLIC_ASK_API_URL=${PUBLIC_ASK_API_URL} PUBLIC_AUTH_ISSUER=${PUBLIC_AUTH_ISSUER}
RUN npm run build && npm prune --omit=dev

FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4322 ASK_API_URL=http://ask:8000/ask/v1
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
USER node
EXPOSE 4322
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:4322/health || exit 1
CMD ["node", "server/server.mjs"]
