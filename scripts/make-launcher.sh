#!/bin/bash
# Builds "Citizen Ship.app": a double-click launcher for the Mac, so the app
# can be started without Terminal. Run from the project folder:
#
#   bash scripts/make-launcher.sh "Citizen Ship"
#
# The launcher is small. It starts the app from the project folder this script
# is in. If you move or rename that folder, run this again.
set -e
NAME="${1:-Citizen Ship}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT_DIR="${2:-$HERE}"
APP="$HERE/$NAME.app"

mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$HERE/assets/icon.icns" "$APP/Contents/Resources/icon.icns"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$NAME</string>
  <key>CFBundleDisplayName</key><string>$NAME</string>
  <key>CFBundleIdentifier</key><string>local.citizenship.launcher</string>
  <key>CFBundleExecutable</key><string>launcher</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
PLIST

cat > "$APP/Contents/MacOS/launcher" <<LAUNCH
#!/bin/bash
# Starts Citizen Ship from its project folder, with no Terminal window.
PROJECT="$PROJECT_DIR"
ELECTRON="\$PROJECT/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
if [ ! -x "\$ELECTRON" ]; then
  osascript -e 'display dialog "Citizen Ship could not find its files. Run npm install in the project folder, then run scripts/make-launcher.sh again." buttons {"OK"} default button 1 with icon caution'
  exit 1
fi
mkdir -p "\$HOME/Library/Logs"
cd "\$PROJECT" && exec "\$ELECTRON" "\$PROJECT" >> "\$HOME/Library/Logs/CitizenShip.log" 2>&1
LAUNCH
chmod +x "$APP/Contents/MacOS/launcher"
echo "Built $APP"
