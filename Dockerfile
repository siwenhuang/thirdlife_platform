FROM node:22-bookworm-slim AS court
WORKDIR /build/rooftop3x3
COPY rooftop3x3 ./
RUN if [ -s build/bundle.tar ]; then tar xf build/bundle.tar -C build; else \
    apt-get update && apt-get install -y --no-install-recommends ca-certificates curl unzip libfontconfig1 libx11-6 libxcursor1 libxinerama1 libxi6 libxrandr2 libasound2 libpulse0 libgl1 libdbus-1-3 && bash deploy/build.sh; fi

# Bake the baseball characters offline. No Blender or build dependencies in Cloud Run.
FROM node:22-bookworm-slim AS players
WORKDIR /players
RUN apt-get update && apt-get install -y --no-install-recommends blender webp && rm -rf /var/lib/apt/lists/*
COPY deploy/baseball/ ./
RUN node pose.mjs --poses && blender -b --factory-startup --python-exit-code 1 -P model.py && \
    node bake.mjs --production && cd player-build/atlas && \
    for p in *.png; do cwebp -quiet -q 91 -m 3 "$p" -o "${p%.png}.webp" || exit 1; done && rm *.png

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
COPY --from=players /players/player-build/atlas ./dist/public/assets/baseball/actors
COPY content ./content
COPY --from=court /build/rooftop3x3/build/bundle/game ./court/game
COPY --from=court /build/rooftop3x3/build/bundle/godot ./court/godot
COPY --from=court /build/rooftop3x3/build/bundle/web ./dist/public/basketball
USER node
CMD ["node", "dist/server.js"]
