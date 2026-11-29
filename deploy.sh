#!/bin/sh
# Deploy home-routine to this server: pull, rebuild, restart.
set -eu
cd "$(dirname "$0")"

if [ ! -f .env ]; then
    echo "ERROR: .env not found. Copy .env.example to .env and fill it in first." >&2
    exit 1
fi

# Pull only if this is a git checkout; skip otherwise (e.g. rsync deploys).
if git rev-parse --git-dir >/dev/null 2>&1; then
    git pull --ff-only
fi

docker compose build
docker compose up -d
docker image prune -f

echo
echo "Deployed. Status:"
docker compose ps
