#!/usr/bin/env bash
# Builds tiles/build/cycle-<hash>.pmtiles and tiles/build/cycle.json from tiles/config.json.
# Needs Java 25+, Node 20+ (after npm ci) and curl. OSM_PBF=/path/to/file.osm.pbf skips the download.
set -euo pipefail
cd "$(dirname "$0")/.."

# rides out short outages, refused connections included (the default --retry gives up on those)
fetch() { curl --fail --location --silent --show-error --retry 8 --retry-all-errors --retry-delay "${RETRY_DELAY:-60}" "$@"; }
conf() { node -p "const c = require('./tiles/config.json'); [c['$1']].flat().join(',')"; }
out=tiles/build
mkdir -p "$out"
rm -f "$out"/*.pmtiles "$out"/cycle.json

jar="$out/planetiler.jar"
check_jar() { echo "$(conf planetilerSha256)  $jar" | sha256sum --check --status; }
if ! { [ -f "$jar" ] && check_jar; }; then
  fetch --output "$jar" "$(conf planetilerUrl)"
  check_jar || { echo "Planetiler: checksum mismatch" >&2; exit 1; }
fi

java -cp "$jar" tiles/CycleProfile.java --test_only=true

pbf="$out/extract.osm.pbf"
if [ -n "${OSM_PBF:-}" ]; then
  cp "$OSM_PBF" "$pbf"
else
  url="$(conf extractUrl)"
  fetch --output "$pbf" "$url"
  expected="$(fetch "$url.md5" | cut -d' ' -f1)"
  echo "$expected  $pbf" | md5sum --check --status || { echo "OSM extract: checksum mismatch" >&2; exit 1; }
fi

java -Xmx4g -cp "$jar" tiles/CycleProfile.java --bounds="${BBOX:-$(conf bbox)}" --tmpdir="$out/tmp"
node tiles/finish.mjs
