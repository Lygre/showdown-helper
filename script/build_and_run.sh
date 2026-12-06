#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

mode="${1:-run}"
case "$mode" in
    run|--build|--debug|--verify|--logs|--telemetry) ;;
    *) echo "Usage: $0 [--build|--verify|--debug|--logs|--telemetry]" >&2; exit 2 ;;
esac

app="Showdown Helper"
bundle="$PWD/build/Build/Products/Debug/$app.app"
if [[ "$mode" != --build ]]; then
    /usr/bin/pkill -x "$app" 2>/dev/null || true
fi
/usr/bin/xcodebuild -quiet -project "$app.xcodeproj" -scheme "$app" \
    -configuration Debug -destination 'platform=macOS' -derivedDataPath "$PWD/build" build

case "$mode" in
    --build) echo "$bundle" ;;
    --debug) /usr/bin/lldb -- "$bundle/Contents/MacOS/$app" ;;
    --verify)
        /usr/bin/open -n "$bundle"
        for _ in {1..15}; do
            if /usr/bin/pgrep -x "$app" >/dev/null; then
                echo "Running $bundle"
                exit 0
            fi
            sleep 0.2
        done
        echo "Could not verify the running app." >&2
        exit 1 ;;
    --logs)
        /usr/bin/open -n "$bundle"
        /usr/bin/log stream --info --style compact --predicate 'process == "Showdown Helper"' ;;
    --telemetry)
        /usr/bin/open -n "$bundle"
        /usr/bin/log stream --info --style compact --predicate 'subsystem == "com.hughbroome.ShowdownHelper"' ;;
    run) /usr/bin/open -n "$bundle" ;;
esac
