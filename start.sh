#!/usr/bin/env bash
# NeuroBridge MVP — Quick Start Script

set -e

echo "======================================"
echo "  NeuroBridge Clinical Decision MVP"
echo "======================================"
echo ""

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# --- Backend ---
echo "[1/2] Starting FastAPI backend on port 8000..."
cd "$ROOT_DIR/backend"

if [ ! -d ".venv" ]; then
  echo "     Creating Python virtual environment..."
  python3 -m venv .venv
fi

source .venv/bin/activate
echo "     Installing backend dependencies..."
pip install -q -r requirements.txt

if [ -f ".env.example" ] && [ ! -f ".env" ]; then
  cp .env.example .env
  echo "     Created .env from .env.example — please add your DEEPSEEK_API_KEY"
fi

echo "     Launching uvicorn..."
uvicorn app:app --host 0.0.0.0 --port 8000 --reload &
BACKEND_PID=$!
echo "     Backend PID: $BACKEND_PID"

sleep 2

# --- Frontend ---
echo ""
echo "[2/2] Starting Vite dev server on port 5173..."
cd "$ROOT_DIR/frontend"
npm install --silent
npm run dev &
FRONTEND_PID=$!
echo "     Frontend PID: $FRONTEND_PID"

echo ""
echo "======================================"
echo "  App running at: http://localhost:5173"
echo "  API running at: http://localhost:8000"
echo ""
echo "  Press Ctrl+C to stop both servers."
echo "======================================"

# Wait for Ctrl+C and clean up
trap "echo 'Shutting down...'; kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; exit 0" INT TERM
wait
