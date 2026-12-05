#!/usr/bin/env bash
# One-time release key setup. Run it on the OWNER's computer, never in CI or a shared machine:
#   gh auth login            # once, as an admin of the GitHub repository
#   bash scripts/setup-release-secrets.sh
# It generates the keys locally and stores them straight into the repository's GitHub Actions secrets with `gh`.
# Nothing is printed. A backup copy stays in ~/abutair-release-keys (outside the repo). BACK IT UP (USB + a second place):
#   - the Android keystore is the app's identity: without it, installed copies can never be updated;
#   - ID_ENC_KEY decrypts the national IDs in the database: without it they are lost for good.
# Safe to run again: a secret that already exists in GitHub is never overwritten.
set -euo pipefail
umask 077
command -v gh >/dev/null || { echo "Install the GitHub CLI (https://cli.github.com) and run: gh auth login"; exit 1; }
command -v openssl >/dev/null || { echo "openssl is required"; exit 1; }
command -v keytool >/dev/null || { echo "keytool is required (install a Java JDK 17, e.g. Temurin)"; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Run: gh auth login"; exit 1; }

REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"
DIR="$HOME/abutair-release-keys"
mkdir -p "$DIR"; chmod 700 "$DIR"
EXISTING="$(gh secret list --repo "$REPO" --json name -q '.[].name')"
has() { grep -qx "$1" <<<"$EXISTING"; }
# Stores a value from a file into a GitHub secret (read by gh from stdin, never on the command line or screen).
put() { if has "$1"; then echo "• $1 already set in GitHub: kept"; else gh secret set "$1" --repo "$REPO" < "$2"; echo "✓ $1 set"; fi; }
gen() { [ -s "$DIR/$1" ] || { eval "$2" > "$DIR/$1"; }; chmod 600 "$DIR/$1"; }

echo "Repository: $REPO"
echo "Backup folder: $DIR"

# --- Android upload key (alias: upload, RSA 4096, 30 years) ---
if has ANDROID_KEYSTORE_BASE64; then
  echo "• Android keystore already in GitHub: kept (the backup in $DIR is the only copy you can read)"
else
  gen keystore-password.txt 'openssl rand -base64 32 | tr -d "\n/+=" | cut -c1-32'
  if [ ! -s "$DIR/upload.keystore" ]; then
    keytool -genkeypair -v -storetype PKCS12 -keystore "$DIR/upload.keystore" -alias upload -keyalg RSA -keysize 4096 -validity 10950 \
      -storepass:file "$DIR/keystore-password.txt" -keypass:file "$DIR/keystore-password.txt" \
      -dname "CN=Abu Tair Family App, O=Abu Tair Family, C=PS" >/dev/null 2>&1
  fi
  base64 < "$DIR/upload.keystore" | tr -d '\n' > "$DIR/upload.keystore.base64"
  printf 'upload' > "$DIR/key-alias.txt"
  put ANDROID_KEYSTORE_BASE64 "$DIR/upload.keystore.base64"
  put ANDROID_KEYSTORE_PASSWORD "$DIR/keystore-password.txt"
  put ANDROID_KEY_PASSWORD "$DIR/keystore-password.txt"
  put ANDROID_KEY_ALIAS "$DIR/key-alias.txt"
  rm -f "$DIR/upload.keystore.base64"
fi

# --- API secrets for the Cloudflare Worker (set on the Worker by the release workflow, never overwritten there) ---
gen jwt-secret.txt 'openssl rand -base64 48 | tr -d "\n"'
gen id-enc-key.txt 'openssl rand -base64 32 | tr -d "\n"'
put JWT_SECRET "$DIR/jwt-secret.txt"
put ID_ENC_KEY "$DIR/id-enc-key.txt"

# --- Owner accounts: typed by you into gh's hidden prompt, never shown ---
for s in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID; do
  if has "$s"; then echo "• $s already set: kept"; continue; fi
  read -r -p "Set $s now? (hidden input) [y/N] " a
  if [[ "$a" =~ ^[Yy]$ ]]; then gh secret set "$s" --repo "$REPO"; fi
done

cat <<MSG

Done. Next:
  1. Copy $DIR to a USB stick and a second safe place. Do not commit it, email it or paste it anywhere.
  2. In GitHub → Settings → Secrets and variables → Actions → Variables, add (not secret):
       API_URL        https://<your worker>.workers.dev   (the production API address)
       D1_DATABASE_ID the id printed by: npx wrangler d1 create abutair
       KV_NAMESPACE_ID the id printed by: npx wrangler kv namespace create CACHE
  3. Optional, for Android push notifications: GOOGLE_SERVICES_JSON_BASE64 secret
       (base64 of google-services.json from a free Firebase project for package ps.abutair.family).
  4. Release: git tag v1.0.0 && git push origin v1.0.0   (or Actions → Release → Run workflow)
MSG
