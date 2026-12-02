#!/usr/bin/env bash
# Mint (and cache) an installation token for the oadp-rebasebot app, for the
# workflow's own run polling. The in-workflow GITHUB_TOKEN allows 1,000
# requests/hour per repository, and concurrent chai-trigger runs polling
# gh run list have exhausted it (2026-12-02, run 46829029609); an
# installation token draws the app's separate 15,000/hour budget instead.
#
# Cached in /tmp with its expiry: installation tokens last one hour, and the
# wait loops can run far longer, so each call re-mints when close to expiry.
# Prints the token on stdout; fails (and the caller falls back to
# GITHUB_TOKEN) if the app id or key is unset or the API calls fail. Never
# prints the key or the JWT.
#
# Shared primitive, deliberately a script and not the
# actions/create-github-app-token action (which mints once per step and
# cannot re-mint inside a job that outlives the one-hour token). Any other
# workflow here that polls the Actions API on GITHUB_TOKEN --
# cve-merge-watch's run-list checks, publish-dashboard-data's run/artifact
# resolution -- can fetch and call this script the way chai-trigger does;
# without it, moving each of those off the per-repository budget would mean
# growing a mint of its own in two more workflows.
set -euo pipefail

cache=/tmp/oadp-rebasebot-app-token
exp_file="${cache}.exp"
now=$(date +%s)
if [ -s "$cache" ] && [ -s "$exp_file" ] && [ $((now + 60)) -lt "$(cat "$exp_file")" ]; then
  cat "$cache"
  exit 0
fi

app_id=${OADP_REBASEBOT_APP_ID:-}
key=${OADP_REBASEBOT_APP_KEY:-}
[ -n "$app_id" ] && [ -n "$key" ] || exit 1

b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
header=$(printf '{"alg":"RS256","typ":"JWT"}' | b64url)
payload=$(printf '{"iat":%d,"exp":%d,"iss":"%s"}' "$((now - 60))" "$((now + 300))" "$app_id" | b64url)
sig=$(printf '%s.%s' "$header" "$payload" | openssl dgst -sha256 -sign <(printf '%s' "$key") | b64url)
jwt="${header}.${payload}.${sig}"
rm -f "$cache" "$exp_file"

installation=$(curl -sf --max-time 30 -H "Authorization: Bearer $jwt" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/app/installations |
  jq -r '[.[] | select(.account.login == "oadp-rebasebot")][0].id // empty') || exit 1
[ -n "$installation" ] || exit 1

resp=$(curl -sf --max-time 30 -X POST -H "Authorization: Bearer $jwt" \
  -H "Accept: application/vnd.github+json" \
  "https://api.github.com/app/installations/${installation}/access_tokens") || exit 1
token=$(jq -r '.token // empty' <<<"$resp")
expires=$(jq -r '.expires_at // empty' <<<"$resp")
[ -n "$token" ] && [ -n "$expires" ] || exit 1

printf '%s' "$token" > "$cache"
chmod 600 "$cache"
date -u -d "$expires" +%s > "$exp_file"
printf '%s' "$token"
