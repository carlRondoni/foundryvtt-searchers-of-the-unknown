#!/usr/bin/env bash
set -euo pipefail

REPO="carlRondoni/foundryvtt-searchers-of-the-unknown"
BASE="https://github.com/$REPO"
# Usage: ./release.sh [version ...]   (default: version in system.json)
# Each version must already have its tag vX.Y.Z.
if [ "$#" -gt 0 ]; then
  VERSIONS=("$@")
else
  VERSIONS=("$(jq -r .version system.json)")
fi
FILES=(system.json searchers.mjs lang module styles templates packs LICENSE)

for V in "${VERSIONS[@]}"; do
  TAG="v$V"
  WORK="$(mktemp -d)"
  OUT="dist/$V"
  git rev-parse -q --verify "refs/tags/$TAG" >/dev/null || { echo "Falta la etiqueta $TAG" >&2; exit 1; }
  mkdir -p "$OUT"

  # export the tagged tree without touching your working copy
  git archive "$TAG" | tar -x -C "$WORK"

  # patch the manifest for this version
  jq --arg v "$V" --arg base "$BASE" '
    .version = $v
    | .manifest = "\($base)/releases/latest/download/system.json"
    | .download = "\($base)/releases/download/v\($v)/searchers-of-the-unknown.zip"
  ' "$WORK/system.json" > "$OUT/system.json"
  cp "$OUT/system.json" "$WORK/system.json"

  # include only the files that exist in that tag
  EXIST=()
  for f in "${FILES[@]}"; do [ -e "$WORK/$f" ] && EXIST+=("$f"); done

  # zip with system.json at the root
  (cd "$WORK" && zip -rq "$OLDPWD/$OUT/searchers-of-the-unknown.zip" "${EXIST[@]}")

  echo "== $V =="
  unzip -l "$OUT/searchers-of-the-unknown.zip" | head -n 15
done