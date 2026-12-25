FROM node:24-alpine
WORKDIR /relay
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY relay.cjs .
USER node
CMD ["node","relay.cjs"]
