# The game server for a LAN night, in a container (Yoshi, 11 Nov 2026: "The local server should run from Docker").
# Built from web/ (lan/compose.yaml sets the context): the packages, the game's build, then the server alone in a
# smaller image that runs as the unprivileged node user. Tonight's data lives in a volume at /app/.data.
# Named lan/Dockerfile, not web/Dockerfile: Railway builds brieltje.be from web/ and would pick up a Dockerfile there.
#
# Node 24.24.0 on Alpine: few packages in it, and nothing the server uses is native. Pinned by digest, so it only
# changes here: look at every rehearsal whether nodejs.org has a newer 24 (docker pull node:24-alpine, then its digest
# from docker image inspect), build, and run npm test.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
# NODE_ENV comes from lan/compose.yaml: production over https (secure cookies, server.mjs), empty over plain http.
# Only what the server reads while it runs: not the game's sources, and not web/public a second time (the build has it in
# dist). server/game.mjs also reads the homes' outlines (src/data) and the traffic's sizes (one model).
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/public/models/traffic.glb ./public/models/traffic.glb
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/private ./private
COPY --from=build --chown=node:node /app/src/data ./src/data
COPY --from=build --chown=node:node /app/shared ./shared
COPY --from=build --chown=node:node /app/server ./server
COPY --from=build --chown=node:node /app/package.json /app/server.mjs ./
RUN mkdir -p /app/.data && chown node:node /app/.data
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s CMD node -e "fetch('http://127.0.0.1:8080/').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "server.mjs"]
