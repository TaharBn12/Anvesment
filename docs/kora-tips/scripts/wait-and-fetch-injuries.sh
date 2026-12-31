#!/bin/bash
# Waits for available API-Football quota (a new key in /tmp/football-api-key or the
# daily reset at 00:00 UTC), then fetches the missing injury lists and rebuilds the
# site. It does NOT poll /status, so it spends no quota while waiting. Safe to re-run.
cd /workspace/chats/8dd4d5bc1078c03630f8e352 || exit 1
LOG=/tmp/injuries-wait.log
KEYFILE=/tmp/football-api-key

count_missing() {
  node -e '
    const fs=require("fs");
    const preds=JSON.parse(fs.readFileSync("data/predictions.json","utf8"));
    const inj=fs.existsSync("data/injuries.json")?JSON.parse(fs.readFileSync("data/injuries.json","utf8")):{};
    console.log(Object.keys(preds).filter(id=>!Object.prototype.hasOwnProperty.call(inj,id)).length);
  '
}
# Fingerprint of the key file: changes when keys are added or replaced.
key_sig() { stat -c '%Y-%s' "$KEYFILE" 2>/dev/null || echo none; }

echo "=== waiter start $(date -u) missing=$(count_missing)" >> "$LOG"
last_sig=""
last_day=""
while true; do
  MISS=$(count_missing)
  if [ "$MISS" = "0" ]; then
    if [ "$last_sig" != "" ]; then
      node build.mjs >> "$LOG" 2>&1
      echo "=== BUILD DONE $(date -u)" >> "$LOG"
    fi
    break
  fi
  sig="$(key_sig)"; day="$(date -u +%F)"
  if [ "$sig" != "$last_sig" ] || [ "$day" != "$last_day" ]; then
    echo "--- try injuries $(date -u) missing=$MISS keyfile=$sig day=$day" >> "$LOG"
    node fetch.mjs injuries >> "$LOG" 2>&1
    MISS=$(count_missing)
    echo "--- injuries run done $(date -u) missing=$MISS" >> "$LOG"
    last_sig="$(key_sig)"; last_day="$day"
    if [ "$MISS" = "0" ]; then
      node build.mjs >> "$LOG" 2>&1
      echo "=== BUILD DONE $(date -u)" >> "$LOG"
      break
    fi
  fi
  sleep 60
done
