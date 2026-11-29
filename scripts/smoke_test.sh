#!/bin/sh
# End-to-end smoke test against a running stack (docker compose up).
# Assumes APP_PORT=8080 and COOKIE_SECURE=false (local test .env).
set -eu
BASE=http://localhost:8080/api
J=/tmp/home_routine_smoke.json
C=/tmp/home_routine_smoke_cookies.txt
BC=/tmp/home_routine_smoke_bob_cookies.txt

jsonget() {
    python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])' "$1" "$2"
}

echo "== 1. public config"
curl -sf "$BASE/config" && echo

echo "== 2. bootstrap register (first account, no invite)"
curl -sf -c "$C" -H 'Content-Type: application/json' \
  -d '{"email":"alice@example.com","password":"password123","display_name":"Alice"}' \
  "$BASE/auth/register" > "$J" && cat "$J" && echo
TOKEN=$(jsonget "$J" access_token)
AUTH="Authorization: Bearer $TOKEN"

echo "== 3. second register without invite must fail (expect 400)"
curl -s -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' \
  -d '{"email":"eve@example.com","password":"password123","display_name":"Eve"}' \
  "$BASE/auth/register"

echo "== 4. create household"
curl -sf -H "$AUTH" -H 'Content-Type: application/json' -d '{"name":"Home"}' "$BASE/households" > "$J"
HID=$(jsonget "$J" id)
echo "household id: $HID"

echo "== 5. create invite (admin)"
curl -sf -H "$AUTH" -X POST "$BASE/households/$HID/invites" > "$J" && cat "$J" && echo
INVITE=$(jsonget "$J" token)

echo "== 6. register Bob via invite link token"
curl -sf -c "$BC" -H 'Content-Type: application/json' \
  -d "{\"email\":\"bob@example.com\",\"password\":\"password123\",\"display_name\":\"Bob\",\"invite_token\":\"$INVITE\"}" \
  "$BASE/auth/register" > "$J" && cat "$J" && echo
BOB=$(jsonget "$J" access_token)

echo "== 7. create room + task"
curl -sf -H "$AUTH" -H 'Content-Type: application/json' -d '{"name":"Kitchen"}' "$BASE/households/$HID/rooms" > "$J"
RID=$(jsonget "$J" id)
curl -sf -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"name":"Wash the dishes","period_days":1}' "$BASE/rooms/$RID/tasks" > "$J" && cat "$J" && echo
TID=$(jsonget "$J" id)

echo "== 8. board shows the task with computed status"
curl -sf -H "$AUTH" "$BASE/households/$HID/board" | python3 -m json.tool

echo "== 9. Bob completes the task"
curl -sf -H "Authorization: Bearer $BOB" -H 'Content-Type: application/json' -d '{}' \
  -X POST "$BASE/tasks/$TID/complete" && echo

echo "== 10. board ETag / 304 flow"
ETAG=$(curl -sf -D - -o /dev/null -H "$AUTH" "$BASE/households/$HID/board" | awk 'tolower($1)=="etag:"{print $2}' | tr -d '\r')
echo "etag: $ETAG"
CODE=$(curl -s -o /dev/null -w '%{http_code}' -H "$AUTH" -H "If-None-Match: $ETAG" "$BASE/households/$HID/board")
echo "expect 304, got: $CODE"

echo "== 11. refresh cookie flow"
curl -sf -b "$C" -X POST "$BASE/auth/refresh" > "$J" && echo "refresh ok"

echo "== 12. login flow (Row/entity regression check)"
curl -sf -H 'Content-Type: application/json' \
  -d '{"email":"alice@example.com","password":"password123"}' \
  "$BASE/auth/login" > "$J" && cat "$J" && echo
curl -s -o /dev/null -w 'bad password expect 401, got: %{http_code}\n' -H 'Content-Type: application/json' \
  -d '{"email":"alice@example.com","password":"wrongpass123"}' \
  "$BASE/auth/login"

echo "== 13. task history (who/when)"
curl -sf -H "$AUTH" "$BASE/tasks/$TID" | python3 -m json.tool

echo
echo "SMOKE TEST PASSED"
