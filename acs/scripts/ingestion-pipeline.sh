#!/bin/bash
set -e

WAIT_MINUTES=${INGESTION_WAIT_MINUTES:-8}
WAIT_SECONDS=$((WAIT_MINUTES * 60))

echo "▶ Phase 1: Submitting manuscripts..."
dotenv -e .env -- playwright test --project=pre-ingestion-submissions

echo ""
echo "⏳ Waiting ${WAIT_MINUTES}m for Scholar1 ingestion..."
ELAPSED=0
while [ $ELAPSED -lt $WAIT_SECONDS ]; do
  REMAINING=$((WAIT_SECONDS - ELAPSED))
  echo "  ${REMAINING}s remaining..."
  sleep 60
  ELAPSED=$((ELAPSED + 60))
done

echo ""
echo "▶ Phase 2: Verifying ingestion (fresh auth + ingestion-verify)..."
dotenv -e .env -- playwright test --project=ingestion-verify

echo ""
echo "✅ Ingestion pipeline complete."
