FROM caddy:2 AS edge
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libfontconfig1 libx11-6 libxcursor1 libxinerama1 libxi6 libxrandr2 libasound2 libpulse0 libgl1 libdbus-1-3 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=edge /usr/bin/caddy /usr/bin/caddy
WORKDIR /srv
COPY web web
COPY game game
COPY godot Caddyfile start.sh ./
ENV HOME=/tmp
USER 65534:65534
EXPOSE 8080
CMD ["bash","/srv/start.sh"]
