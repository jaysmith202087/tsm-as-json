#!/usr/bin/env bash
# Regenerates test/fixtures/*.tsm using InfluxDB's own tsm1 writer and encoders.
#
# It sparse-clones influxdata/influxdb, copies only the TSM writer/encoder files
# into a throwaway Go module (stubbing the two internal packages they touch),
# and runs main.go to write sample.tsm, tiny.tsm and sample.expected.json.
#
# Requirements: git, go >= 1.21, python3.
set -euo pipefail

INFLUX_REF="${INFLUX_REF:-v1.11.8}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(cd "$HERE/../.." && pwd)/test/fixtures"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

git clone -q --depth 1 --branch "$INFLUX_REF" --filter=blob:none --sparse \
  https://github.com/influxdata/influxdb.git "$WORK/influxdb"
git -C "$WORK/influxdb" sparse-checkout set tsdb/engine/tsm1
SRC="$WORK/influxdb/tsdb/engine/tsm1"

MOD="$WORK/gen"
mkdir -p "$MOD/tsm1" "$MOD/pool" "$MOD/tsdb"
cp "$SRC"/{writer,float,int,timestamp,bool,string,encoding,bit_reader}.go "$MOD/tsm1/"
cp "$HERE/main.go" "$MOD/main.go"

python3 - "$SRC" "$MOD" <<'EOF'
import re, sys
src, mod = sys.argv[1], sys.argv[2]

# encoding.go: drop influxql, point pool/tsdb at local stubs.
p = f"{mod}/tsm1/encoding.go"
s = open(p).read()
s = s.replace('\t"github.com/influxdata/influxql"\n', '')
s = s.replace('github.com/influxdata/influxdb/pkg/pool', 'fixturegen/pool')
s = s.replace('github.com/influxdata/influxdb/tsdb', 'fixturegen/tsdb')
s = re.sub(r'func \(a Values\) InfluxQLType\(\).*?\n}\n', '', s, flags=re.S)
open(p, 'w').write(s)

# encoding.gen.go: keep the Values types, drop the tsdb array helpers.
s = open(f"{src}/encoding.gen.go").read()
s = s.replace('\t"github.com/influxdata/influxdb/tsdb"\n', '')
parts = re.split(r'(?m)^(?=func |// [A-Z]\w+ .*\nfunc )', s)
out = []
for part in parts:
    m = re.match(r'(.*?\n}\n)(.*)', part, re.S)
    if 'tsdb.' in part and m and 'tsdb.' in m.group(1):
        out.append(m.group(2))
    else:
        out.append(part)
open(f"{mod}/tsm1/encoding.gen.go", 'w').write(''.join(out))

# indexEntries lives in reader.go.
r = open(f"{src}/reader.go").read()
m = re.search(r'type indexEntries struct.*?\nfunc \(a \*indexEntries\) WriteTo.*?\n}\n', r, re.S)
open(f"{mod}/tsm1/extra.go", 'w').write('package tsm1\n\nimport "io"\n\n' + m.group(0))
EOF

cat > "$MOD/pool/pool.go" <<'EOF'
package pool

type Generic struct{ fn func(int) interface{} }

func NewGeneric(n int, fn func(int) interface{}) *Generic { return &Generic{fn} }
func (g *Generic) Get(sz int) interface{}                { return g.fn(sz) }
func (g *Generic) Put(v interface{})                     {}
EOF

cat > "$MOD/tsdb/tsdb.go" <<'EOF'
package tsdb

const DefaultMaxPointsPerBlock = 1000
const EOF = int64(-1) << 63
EOF

cd "$MOD"
go mod init fixturegen >/dev/null 2>&1
go get github.com/dgryski/go-bitstream github.com/golang/snappy github.com/jwilder/encoding >/dev/null
mkdir -p "$OUT"
go run . "$OUT"
echo "fixtures written to $OUT"
