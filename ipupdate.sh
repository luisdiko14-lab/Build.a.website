#!/usr/bin/env bash
set -euo pipefail

: "${UPDATE_KEY:?Missing UPDATE_KEY environment variable}"

HOST="${DNS_EXIT_HOST:-nexuswebbuilder.jo3.org}"
LOG_FILE="${DNS_EXIT_LOG:-logs/ipupdate.log}"

mkdir -p "$(dirname "$LOG_FILE")"

curl --fail --silent --show-error --retry 3 --retry-all-errors \
  --get "https://api.dnsexit.com/dns/ud/" \
  --data-urlencode "apikey=$UPDATE_KEY" \
  --data-urlencode "host=$HOST" \
  >> "$LOG_FILE" 2>&1

printf '[%s] DNSExit update requested for %s\n' "$(date -u +%FT%TZ)" "$HOST" >> "$LOG_FILE"
