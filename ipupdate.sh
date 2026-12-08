#!/usr/bin/env bash
set -euo pipefail

: "${UPDATE_KEY:?Missing UPDATE_KEY environment variable}"

HOST="${DNS_EXIT_HOST:-nexuswebbuilder.jo3.org}"
IP="${DNS_EXIT_IP:-193.187.100.113}"
LOG_FILE="${DNS_EXIT_LOG:-logs/ipupdate.log}"

mkdir -p "$(dirname "$LOG_FILE")"

response="$(curl --fail --silent --show-error --retry 3 --retry-all-errors \
  "https://api.dnsexit.com/dns/ud/?apikey=$UPDATE_KEY" \
  --data-urlencode "host=$HOST" \
  --data-urlencode "ip=$IP")"

parsed="$(printf '%s' "$response" | python3 -c '
import json, sys
data = json.load(sys.stdin)
print(str(data.get("code", -1)))
print(str(data.get("message", "")))
')"

code="$(printf '%s\n' "$parsed" | sed -n '1p')"
message="$(printf '%s\n' "$parsed" | sed -n '2p')"
timestamp="$(date -u +%FT%TZ)"

case "$code" in
  0) status="SUCCESS: DNSExit updated $HOST to $IP" ;;
  1) status="UNCHANGED: $HOST already points to $IP" ;;
  *)
    printf '[%s] ERROR: DNSExit returned code %s: %s | raw=%s\n' \
      "$timestamp" "$code" "$message" "$response" | tee -a "$LOG_FILE" >&2
    exit 1
    ;;
esac

printf '[%s] %s | API message: %s\n' "$timestamp" "$status" "$message" | tee -a "$LOG_FILE"
