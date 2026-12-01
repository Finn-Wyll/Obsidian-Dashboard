#!/usr/bin/env bash
# Runs the app in the iOS Simulator with a sample vault (ios/Preview/Garden)
# and saves screenshots of the main screens to ios/build/screens.
# Run from the repository root on a Mac, after ios/build.sh has prepared ios/Resources/web.
set -euo pipefail
cd ios
xcodegen generate >/dev/null
xcodebuild -project Inkwell.xcodeproj -scheme Inkwell -configuration Debug \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath build/sim \
  CODE_SIGNING_ALLOWED=NO build -quiet
app=build/sim/Build/Products/Debug-iphonesimulator/Inkwell.app

device=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
d=json.load(sys.stdin)["devices"]
names=[x for r in d for x in d[r] if "iPhone" in x["name"] and "Pro" in x["name"]]
print(sorted(names,key=lambda x:x["name"])[-1]["udid"])')
xcrun simctl boot "$device" || true
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"

data=$(xcrun simctl get_app_container "$device" app.inkwell.desktop data)
rm -rf "$data/Documents/Garden"
mkdir -p "$data/Documents"
cp -R Preview/Garden "$data/Documents/Garden"
xcrun simctl spawn "$device" defaults write app.inkwell.desktop inkwell.lastVault "$data/Documents/Garden"
xcrun simctl status_bar "$device" override --time 9:41 --batteryState charged --batteryLevel 100 || true

mkdir -p build/screens
shot() { # name, then launch arguments
  local name=$1; shift
  xcrun simctl terminate "$device" app.inkwell.desktop 2>/dev/null || true
  xcrun simctl launch "$device" app.inkwell.desktop "$@" >/dev/null
  sleep 9
  xcrun simctl io "$device" screenshot "build/screens/$name.png" >/dev/null
  echo "saved $name"
}
shot 1-today
shot 2-pages -InkwellTab pages
shot 3-page -InkwellTab pages -InkwellOpen Welcome.md
shot 4-tasks -InkwellTab tasks
shot 5-search -InkwellTab search
shot 6-graph -InkwellTab pages -InkwellOpen graph
shot 8-vaults -InkwellVaults YES
shot 8b-templates -InkwellTab pages -InkwellOpen templates
shot 9-today-redline -InkwellSkin redline
shot 10-pages-levelup -InkwellTab pages -InkwellSkin levelup
shot 11-vaults-glam -InkwellSkin glam -InkwellVaults YES
shot 12-page-redline -InkwellSkin redline -InkwellTab pages -InkwellOpen Welcome.md
shot 13-settings-paper -InkwellSkin paper
xcrun simctl ui "$device" appearance dark
shot 7-page-dark -InkwellTab pages -InkwellOpen "Projects/Garden redesign.md" -InkwellDump YES
cat "$data/Documents/layout.json" || true; echo
