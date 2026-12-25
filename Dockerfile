FROM node:22-bookworm-slim AS court
WORKDIR /build/rooftop3x3
COPY rooftop3x3 ./
RUN if [ -s build/bundle.tar ]; then tar xf build/bundle.tar -C build; else \
    apt-get update && apt-get install -y --no-install-recommends ca-certificates curl unzip libfontconfig1 libx11-6 libxcursor1 libxinerama1 libxi6 libxrandr2 libasound2 libpulse0 libgl1 libdbus-1-3 && bash deploy/build.sh; fi

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json build.mjs ./
COPY src ./src
COPY site ./site
RUN npm run build

FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends libfontconfig1 libx11-6 libxcursor1 libxinerama1 libxi6 libxrandr2 libasound2 libpulse0 libgl1 libdbus-1-3 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY content ./content
COPY --from=court /build/rooftop3x3/build/bundle/game ./court/game
COPY --from=court /build/rooftop3x3/build/bundle/godot ./court/godot
COPY --from=court /build/rooftop3x3/build/bundle/web ./dist/public/basketball
USER node
CMD ["node", "dist/server.js"]
