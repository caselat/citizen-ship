#!/bin/bash
# Builds "Citizen Ship.app": a double-click launcher for the Mac, so the app
# can be started without Terminal. Run from the project folder:
#
#   bash scripts/make-launcher.sh "Citizen Ship"
#
# The launcher is small. It starts the app from this project folder, so the
# project must stay at ~/HaulerCopilotWeb (or re-run this after moving it,
# passing the new folder as the second argument).
set -e
NAME="${1:-Citizen Ship}"
PROJECT_DIR="${2:-\$HOME/HaulerCopilotWeb}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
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
  osascript -e 'display dialog "Citizen Ship could not find its files. The project folder must be at ~/HaulerCopilotWeb with npm install already run." buttons {"OK"} default button 1 with icon caution'
  exit 1
fi
mkdir -p "\$HOME/Library/Logs"
cd "\$PROJECT" && exec "\$ELECTRON" "\$PROJECT" >> "\$HOME/Library/Logs/CitizenShip.log" 2>&1
LAUNCH
chmod +x "$APP/Contents/MacOS/launcher"
echo "Built $APP"
