#!/usr/bin/env bash
# Run before every release. CI runs it too. Add the tests here once the stack is chosen.
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(tr -d '[:space:]' < VERSION)
if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "VERSION must be x.y.z, got '$VERSION'" >&2
  exit 1
fi
NOTES=$(python3 scripts/release-notes.py "$VERSION")
if ! [[ "$NOTES" =~ [^[:space:]] ]]; then
  echo "README.md has no '### $VERSION' section with release notes" >&2
  exit 1
fi
echo "OK: $VERSION"
