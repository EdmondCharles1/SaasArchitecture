#!/bin/sh
set -e

echo "=== TDS Backend Starting ==="

# Run database migrations
echo "Running database migrations..."
npx medusa db:migrate

echo "Migrations complete. Starting server..."
exec "$@"
