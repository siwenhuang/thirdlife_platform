#!/usr/bin/env bash
set -eu
./godot --headless --path /srv/game --script res://server/run.gd &
court=$!
trap 'kill "$court" "${edge:-$court}" 2>/dev/null || true' EXIT
for i in $(seq 1 120); do
  if (echo >/dev/tcp/127.0.0.1/9024) 2>/dev/null; then break; fi
  kill -0 "$court"
  sleep .1
done
caddy run --config /srv/Caddyfile --adapter caddyfile &
edge=$!
wait -n "$court" "$edge"
