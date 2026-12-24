#!/usr/bin/env bash
# Run once, on your own computer, before the first release with apps.
# It makes the public downloads repository and the key that signs the Android app,
# and saves both secrets in GitHub. Needs git, openssl and gh (signed in).
set -euo pipefail
cd "$(dirname "$0")/.."

# Git Bash on Windows would turn "/CN=..." into a folder.
export MSYS_NO_PATHCONV=1
SOURCE=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
OWNER=$(sed -E 's/.*"owner": "([^"]+)".*/\1/' src/shared/downloads.json)
REPO=$(sed -E 's/.*"repo": "([^"]+)".*/\1/' src/shared/downloads.json)
KEY=${1:-$HOME/pixboard-android-key.p12}

if gh repo view "$OWNER/$REPO" >/dev/null 2>&1; then
  echo "$OWNER/$REPO already exists"
else
  gh repo create "$OWNER/$REPO" --public --add-readme --description "Downloads for PixBoard"
fi

if [ -e "$KEY" ]; then
  read -rsp "Password of the key in $KEY: " PASSWORD; echo
  PASSWORD="$PASSWORD" openssl pkcs12 -in "$KEY" -passin env:PASSWORD -nokeys >/dev/null
else
  PASSWORD=$(openssl rand -hex 24)
  TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
  openssl req -x509 -newkey rsa:4096 -nodes -days 36500 -subj "/CN=PixBoard" -keyout "$TMP/key" -out "$TMP/cert" 2>/dev/null
  (umask 077; PASSWORD="$PASSWORD" openssl pkcs12 -export -name pixboard -inkey "$TMP/key" -in "$TMP/cert" -passout env:PASSWORD -out "$KEY")
  echo
  echo "Made the Android key: $KEY"
  echo "Its password:         $PASSWORD"
  echo "Keep both somewhere safe. Without them, installed Android apps can never be updated."
  echo
fi
openssl base64 -A -in "$KEY" | gh secret set ANDROID_KEYSTORE_BASE64 --repo "$SOURCE"
printf %s "$PASSWORD" | gh secret set ANDROID_KEYSTORE_PASSWORD --repo "$SOURCE"

echo "Now make a token that can publish only to $OWNER/$REPO:"
echo "  https://github.com/settings/personal-access-tokens/new"
echo "  Resource owner: $OWNER. Only select repositories: $REPO. Permissions: Contents, read and write."
read -rsp "Paste the token here: " TOKEN; echo
GH_TOKEN="$TOKEN" gh api "repos/$OWNER/$REPO" --jq '"The token works for " + .full_name'
printf %s "$TOKEN" | gh secret set DOWNLOADS_TOKEN --repo "$SOURCE"
gh workflow run release.yml --repo "$SOURCE" --ref main
echo "Done. A release build is starting: https://github.com/$SOURCE/actions/workflows/release.yml"
