#!/usr/bin/env bash
# Builds the native iPhone app as an unsigned .ipa (for sideloading, Resigner).
# Usage: ios/build.sh <version> [output.ipa]   (run from the repository root, on a Mac)
set -euo pipefail
version="${1:-0.0.0}"
out="${2:-ios/build/Inkwell-${version}-iOS-unsigned.ipa}"

# 1. The engine page (vault code + page editor) the app hosts.
npm run build:embed
rm -rf ios/Resources/web
mkdir -p ios/Resources
cp -R dist-embed ios/Resources/web

# 2. The Xcode project.
command -v xcodegen >/dev/null || brew install xcodegen
(cd ios && xcodegen generate)

# 3. Build for devices without a signing certificate.
(cd ios && xcodebuild -project Inkwell.xcodeproj -scheme Inkwell -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath build/dd \
  MARKETING_VERSION="$version" CURRENT_PROJECT_VERSION="${GITHUB_RUN_NUMBER:-1}" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build)

# 4. Package.
rm -rf ios/build/Payload
mkdir -p ios/build/Payload "$(dirname "$out")"
cp -R ios/build/dd/Build/Products/Release-iphoneos/Inkwell.app ios/build/Payload/
(cd ios/build && rm -f payload.zip && zip -qry payload.zip Payload)
mv ios/build/payload.zip "$out"
echo "Built $out"
unzip -l "$out" | tail -1
