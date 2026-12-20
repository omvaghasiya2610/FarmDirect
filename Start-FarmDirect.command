#!/bin/bash
set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
PORT=5001
URL="http://localhost:$PORT/"

echo "=========================================="
echo "  Starting FarmDirect Marketplace"
echo "=========================================="

# Install dependencies if missing
if [ ! -d "$PROJECT_DIR/server/node_modules" ]; then
  echo "Installing backend dependencies..."
  (cd "$PROJECT_DIR/server" && npm install)
fi

if [ ! -d "$PROJECT_DIR/client/node_modules" ]; then
  echo "Installing frontend dependencies..."
  (cd "$PROJECT_DIR/client" && npm install)
fi

# Ensure server .env exists
if [ ! -f "$PROJECT_DIR/server/.env" ] && [ -f "$PROJECT_DIR/server/.env.example" ]; then
  cp "$PROJECT_DIR/server/.env.example" "$PROJECT_DIR/server/.env"
fi

# Build frontend bundle if dist/ is missing
if [ ! -f "$PROJECT_DIR/client/dist/index.html" ]; then
  echo "Building FarmDirect frontend..."
  (cd "$PROJECT_DIR/client" && npm run build)
fi

# If already running on port 5001, just open the browser
if lsof -i :$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "FarmDirect is already running at $URL"
  open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL"
  exit 0
fi

# Open browser once the server becomes healthy
(
  for i in $(seq 1 30); do
    if curl -s "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
      open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL"
      exit 0
    fi
    sleep 1
  done
) &

echo "Launching FarmDirect at $URL"
echo "Your data is saved locally inside $PROJECT_DIR/.farmdirect-db"
echo "Keep this terminal window open while using FarmDirect (Ctrl+C to stop)."
echo ""

cd "$PROJECT_DIR/server"
exec node server.js
