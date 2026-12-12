# Build: the static pages, the server bundle and the Pagefind index. Then drop dev dependencies.
FROM node:26-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG PUBLIC_SITE_URL=https://sayedstack.com
# Empty until Ask is live; the footer link appears once it is set.
ARG PUBLIC_ASK_URL=
ARG PUBLIC_ASK_API_URL=https://api.sayedstack.com/ask/v1
ENV NODE_ENV=production
ENV PUBLIC_SITE_URL=${PUBLIC_SITE_URL}
ENV PUBLIC_ASK_URL=${PUBLIC_ASK_URL}
ENV PUBLIC_ASK_API_URL=${PUBLIC_ASK_API_URL}

RUN npm run build && npm prune --omit=dev

# Runtime: Node serving prerendered files and request-rendered blog pages (ADR 0013), as the non-root
# `node` user. The app files stay owned by root, so the process cannot change them.
FROM node:26-alpine AS runtime

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4321

WORKDIR /app

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server

USER node

EXPOSE 4321

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:4321/health || exit 1

CMD ["node", "server/server.mjs"]
