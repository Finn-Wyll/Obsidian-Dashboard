#!/usr/bin/env bash
# Screenshots of the iPhone app in the Simulator with a sample vault
# (ios/Preview/Garden), saved to ios/build/screens. On demand only: the
# "iOS Preview" workflow runs it; builds and releases never wait for it.
#
#   ios/preview.sh          a quick set (Today, Pages, a page, Tasks, a skin)
#   ios/preview.sh all      every screen and skin
#
# Run from the repository root on a Mac, after the engine page is built into
# ios/Resources/web (ios/build.sh does that, or: npm run build:embed and copy).
set -euo pipefail
set_name="${1:-quick}"
cd ios

# The Simulator boots while the app compiles.
device=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
d=json.load(sys.stdin)["devices"]
names=[x for r in d for x in d[r] if "iPhone" in x["name"] and "Pro" in x["name"]]
print(sorted(names,key=lambda x:x["name"])[-1]["udid"])')
xcrun simctl boot "$device" 2>/dev/null || true

xcodegen generate >/dev/null
# Only this Simulator's architecture, no indexing: a much smaller build.
xcodebuild -project Inkwell.xcodeproj -scheme Inkwell -configuration Debug \
  -destination "id=$device" -derivedDataPath build/sim \
  ONLY_ACTIVE_ARCH=YES COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO build -quiet
app=build/sim/Build/Products/Debug-iphonesimulator/Inkwell.app

xcrun simctl bootstatus "$device" -b >/dev/null
xcrun simctl install "$device" "$app"

data=$(xcrun simctl get_app_container "$device" app.inkwell.desktop data)
rm -rf "$data/Documents/Garden"
mkdir -p "$data/Documents"
cp -R Preview/Garden "$data/Documents/Garden"
xcrun simctl spawn "$device" defaults write app.inkwell.desktop inkwell.lastVault "$data/Documents/Garden"
xcrun simctl status_bar "$device" override --time 9:41 --batteryState charged --batteryLevel 100 || true

mkdir -p build/screens
ready="$data/Documents/.preview-ready"
shot() { # name, then launch arguments
  local name=$1; shift
  rm -f "$ready"
  xcrun simctl terminate "$device" app.inkwell.desktop 2>/dev/null || true
  xcrun simctl launch "$device" app.inkwell.desktop -InkwellPreview YES "$@" >/dev/null
  # The app marks the screen ready once its content is on screen; then a beat for animations.
  for _ in $(seq 1 80); do [ -f "$ready" ] && break; sleep 0.25; done
  [ -f "$ready" ] || echo "  ($name: no ready signal after 20 s)"
  sleep 0.7
  xcrun simctl io "$device" screenshot "build/screens/$name.png" >/dev/null
  echo "saved $name"
}

shot 1-today
shot 2-pages -InkwellTab pages
shot 3-page -InkwellTab pages -InkwellOpen Welcome.md
shot 4-tasks -InkwellTab tasks
shot 9-today-redline -InkwellSkin redline
if [ "$set_name" = "all" ]; then
  shot 5-search -InkwellTab search
  shot 6-graph -InkwellTab pages -InkwellOpen graph
  shot 8-vaults -InkwellVaults YES
  shot 8b-templates -InkwellTab pages -InkwellOpen templates
  shot 10-pages-levelup -InkwellTab pages -InkwellSkin levelup
  shot 11-vaults-glam -InkwellSkin glam -InkwellVaults YES
  shot 12-page-redline -InkwellSkin redline -InkwellTab pages -InkwellOpen Welcome.md
  shot 13-settings-paper -InkwellSkin paper
  xcrun simctl ui "$device" appearance dark
  shot 7-page-dark -InkwellSkin paper -InkwellTab pages -InkwellOpen "Projects/Garden redesign.md"
fi
# Leave the app on Paper for the next run (the skin is remembered).
xcrun simctl launch "$device" app.inkwell.desktop -InkwellSkin paper >/dev/null
sleep 3
