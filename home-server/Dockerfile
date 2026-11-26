# Game server for the home server (replaces Render). Like on Render, only server/ is used: plain
# JavaScript, no build step.
FROM node:22-alpine
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server/src src
USER node
EXPOSE 3000
CMD ["node", "src/index.js"]
