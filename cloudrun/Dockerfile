FROM node:22-alpine
ENV NODE_ENV=production PORT=8080
WORKDIR /srv/game
COPY --chown=node:node server.cjs LICENSE-ws.txt ./
USER node
EXPOSE 8080
CMD ["node", "server.cjs"]
