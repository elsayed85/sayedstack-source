# The dashboard is static files: built with Node, served by unprivileged nginx on 8080.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.30-alpine
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/headers.conf /etc/nginx/snippets/headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
# Skip the image's entrypoint scripts: they rewrite config files, and the root filesystem is read-only.
ENTRYPOINT ["nginx", "-g", "daemon off;"]
