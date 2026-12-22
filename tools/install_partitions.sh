#!/usr/bin/env bash
# Adds "Continuum (1.75MB APP / 2.1MB storage)" to Arduino IDE -> Tools -> Partition Scheme (ESP32-C3 and S3 boards).
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
CORE="$(ls -d "$HOME"/.arduino15/packages/esp32/hardware/esp32/*/ 2>/dev/null | sort -V | tail -1)"
[ -z "$CORE" ] && { echo "ESP32 core not found in ~/.arduino15 - install it from Boards Manager first"; exit 1; }
cp "$HERE/continuum.csv" "$CORE/tools/partitions/continuum.csv"
F="$CORE/boards.local.txt"
[ -f "$F" ] && [ -n "$(tail -c1 "$F")" ] && echo >> "$F"   # make sure the file ends with a newline
if grep -q "PartitionScheme.continuum" "$F" 2>/dev/null; then echo "menu entry already present"; else
  for B in esp32c3 esp32s3; do
    cat >> "$F" <<EOT
$B.menu.PartitionScheme.continuum=Continuum (1.75MB APP / 2.1MB storage)
$B.menu.PartitionScheme.continuum.build.partitions=continuum
$B.menu.PartitionScheme.continuum.upload.maximum_size=1835008
EOT
  done
fi
echo "Installed into $CORE"
echo "Now RESTART Arduino IDE, then: Tools -> Partition Scheme -> Continuum (1.75MB APP / 2.1MB storage)"
