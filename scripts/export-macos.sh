#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "The macOS export must be built on macOS." >&2
  exit 1
fi

JDK_PATH="${1:-${JAVA_HOME:-}}"
OUTPUT_DIRECTORY="${2:-exports}"
if [[ -z "$JDK_PATH" || ! -x "$JDK_PATH/bin/java" || ! -x "$JDK_PATH/bin/javac" ]]; then
  echo "Usage: scripts/export-macos.sh /path/to/jdk-21 [output-directory]" >&2
  exit 1
fi
if ! "$JDK_PATH/bin/java" -version 2>&1 | grep -Eq 'version "21([.]|")'; then
  echo "The portable macOS export requires Java 21." >&2
  exit 1
fi

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "JSON.parse(require('fs').readFileSync('$PROJECT_ROOT/src-tauri/tauri.conf.json','utf8')).version")"
SOURCE_APP="$PROJECT_ROOT/src-tauri/target/release/bundle/macos/Axoli Creator.app"
STAGING_ROOT="$PROJECT_ROOT/$OUTPUT_DIRECTORY/.axoli-macos-export-staging"
APP_ROOT="$STAGING_ROOT/Axoli Creator"
ZIP_PATH="$PROJECT_ROOT/$OUTPUT_DIRECTORY/Axoli Creator $VERSION macOS arm64.zip"

[[ -d "$SOURCE_APP" ]] || { echo "Missing Tauri app bundle: $SOURCE_APP" >&2; exit 1; }
mkdir -p "$PROJECT_ROOT/$OUTPUT_DIRECTORY"
rm -rf "$STAGING_ROOT"
rm -f "$ZIP_PATH"
mkdir -p "$APP_ROOT"
ditto "$SOURCE_APP" "$APP_ROOT/Axoli Creator.app"
ditto "$JDK_PATH" "$APP_ROOT/Axoli Creator.app/Contents/Resources/jdk"
mkdir -p "$APP_ROOT/Axoli Creator.app/Contents/Resources/license"
cp "$PROJECT_ROOT/app/README-macOS.txt" "$APP_ROOT/README.txt"
cp "$PROJECT_ROOT/app/THIRD-PARTY-NOTICES.txt" "$APP_ROOT/Axoli Creator.app/Contents/Resources/license/THIRD-PARTY-NOTICES.txt"
cp "$PROJECT_ROOT/vendor/blockly/LICENSE.txt" "$APP_ROOT/Axoli Creator.app/Contents/Resources/license/blockly-apache-2.0.txt"

# Temurin ships shared-class archives as read-only. Ad-hoc signing needs to add
# signature metadata throughout the staged bundle, so normalize only that copy.
chmod -R u+w "$APP_ROOT/Axoli Creator.app"
codesign --force --sign - "$APP_ROOT/Axoli Creator.app"
codesign --verify --deep --strict --verbose=2 "$APP_ROOT/Axoli Creator.app"
ditto -c -k --sequesterRsrc --keepParent "$APP_ROOT" "$ZIP_PATH"
ZIP_LIST="$STAGING_ROOT/zip-contents.txt"
unzip -Z1 "$ZIP_PATH" > "$ZIP_LIST"
if ! grep -Eq '^Axoli Creator/Axoli Creator[.]app/Contents/MacOS/[^/]+$' "$ZIP_LIST"; then
  echo "The macOS app executable is missing from the archive." >&2
  exit 1
fi
if ! grep -Fqx 'Axoli Creator/Axoli Creator.app/Contents/Resources/jdk/bin/java' "$ZIP_LIST"; then
  echo "The embedded Java runtime is missing from the archive." >&2
  exit 1
fi
if grep -Eq '(^|/)(node_modules|src|tests|services|[.]git|[.]agents)(/|$)' "$ZIP_LIST"; then
  echo "Development-only files entered the macOS export." >&2
  exit 1
fi

rm -rf "$STAGING_ROOT"
shasum -a 256 "$ZIP_PATH"
du -h "$ZIP_PATH"
