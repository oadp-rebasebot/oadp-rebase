#!/bin/bash
set -euo pipefail

DOWNSTREAM_VELERO_REPO="openshift/velero"
DOWNSTREAM_VELERO_BRANCH="oadp-1.7"
TARGET_DIR="config/crd/bases"


# Similar to: https://github.com/openshift-eng/rebasebot/blob/846d846969accb3c2eababc8b23cc73ed3d484ca/rebasebot/builtin-hooks/update_go_modules.sh#L6
stage_and_commit(){
    if [[ -z "${REBASEBOT_GIT_USERNAME:-}" || -z "${REBASEBOT_GIT_EMAIL:-}" ]]; then
        author_flag=()
    else
        author_flag=(--author="$REBASEBOT_GIT_USERNAME <$REBASEBOT_GIT_EMAIL>")
    fi

    if [[ -n $(git status --porcelain) ]]; then
        git add -A
        git commit "${author_flag[@]}" -q \
          -m "UPSTREAM: <drop>: update Velero CRDs @ ${DOWNSTREAM_VELERO_BRANCH}"
    fi
}

# Download CRDs from openshift/velero
for folder in v1/bases v2alpha1/bases; do
  api_url="https://api.github.com/repos/$DOWNSTREAM_VELERO_REPO/contents/config/crd/$folder?ref=$DOWNSTREAM_VELERO_BRANCH"
  if ! listing=$(curl -fsSL --retry 3 --retry-delay 2 "$api_url"); then
    echo "Failed to list CRDs from $api_url" >&2
    exit 1
  fi
  mapfile -t files < <(jq -r '.[] | .download_url // empty' <<< "$listing")
  if [ "${#files[@]}" -eq 0 ] || [ -z "${files[0]}" ]; then
    echo "No CRD downloads found at $api_url" >&2
    exit 1
  fi
  for file in "${files[@]}"; do
    echo "Downloading: $file"
    echo "Saving to: $TARGET_DIR/$(basename "$file")"
    tmp="$(mktemp)"
    if ! curl -fsSL --retry 3 --retry-delay 2 "$file" -o "$tmp"; then
      echo "Failed to download $file" >&2
      rm -f "$tmp"
      exit 1
    fi
    mv "$tmp" "$TARGET_DIR/$(basename "$file")"
  done
done

stage_and_commit
