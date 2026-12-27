FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm ci --fetch-retries=1 --no-audit --no-fund
COPY index.html main.jsx style.css ./
COPY public public
RUN npm run build && npm prune --omit=dev
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DB=/state/twiggy.db
RUN mkdir /state && chown node:node /state
COPY --from=build /app/node_modules node_modules
COPY --from=build --chown=node:node /app/dist dist
COPY --chown=node:node package.json server.js storage.js agent.js commerce.js ./
COPY --chown=node:node data data
USER node
EXPOSE 3000
VOLUME /state
CMD ["node","server.js"]
