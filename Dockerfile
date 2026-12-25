FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginx:alpine
RUN sed -i '/application\/javascript/s/ js;/ js mjs;/' /etc/nginx/mime.types
COPY --from=build /app/dist/ /usr/share/nginx/html/
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --start-interval=2s CMD wget -q -O /dev/null http://127.0.0.1/index.html || exit 1
COPY cache.conf /etc/nginx/conf.d/studio-cache.conf
COPY ai-location.conf /etc/nginx/ai-location.conf
RUN sed -i '/^server {/a\    include /etc/nginx/ai-location.conf;' /etc/nginx/conf.d/default.conf
