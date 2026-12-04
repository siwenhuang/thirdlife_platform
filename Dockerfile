FROM node:22-slim
WORKDIR /app
COPY package.json server.mjs ./
COPY site ./site
ENV NODE_ENV=production
USER node
CMD ["node", "server.mjs"]
