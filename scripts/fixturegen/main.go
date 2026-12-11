// Generates TSM fixture files with InfluxDB's own tsm1 writer/encoders and
// dumps the expected decoded contents as JSON for the TypeScript test suite.
package main

import (
	"encoding/json"
	"fmt"
	"math"
	"math/rand"
	"os"
	"path/filepath"
	"sort"
	"strconv"

	"fixturegen/tsm1"
)

type point struct {
	Time  string      `json:"time"`
	Value interface{} `json:"value"`
}

type series struct {
	Key    string  `json:"key"`
	Type   string  `json:"type"`
	Points []point `json:"points"`
}

type fixture struct {
	Series []series `json:"series"`
}

type entry struct {
	key    string
	typ    string
	blocks []tsm1.Values
}

func ts(start, step int64, n int) []int64 {
	out := make([]int64, n)
	for i := range out {
		out[i] = start + int64(i)*step
	}
	return out
}

func main() {
	outDir := os.Args[1]
	r := rand.New(rand.NewSource(42))
	base := int64(1765411200000000000) // 2025-12-11T00:00:00Z

	var entries []entry

	// --- floats: regular 10s interval (RLE timestamps), gorilla values
	{
		var vals tsm1.Values
		for i, t := range ts(base, 10e9, 500) {
			vals = append(vals, tsm1.NewValue(t, 20+math.Sin(float64(i)/10)*5))
		}
		entries = append(entries, entry{"cpu,host=server01,region=us-east#!~#usage_user", "float", []tsm1.Values{vals}})
	}
	// floats with repeats, negatives, extremes, irregular timestamps (packed simple8b)
	{
		var vals tsm1.Values
		t := base
		special := []float64{0, -0.0, 1, 1, 1, -1.5, math.MaxFloat64, -math.MaxFloat64, math.SmallestNonzeroFloat64, math.Inf(1), math.Inf(-1), 3.141592653589793, 1e-300, 123456789.125}
		for i := 0; i < 300; i++ {
			t += int64(r.Intn(5000)+1) * 1e6
			var v float64
			if i < len(special) {
				v = special[i]
			} else {
				v = r.NormFloat64() * 1000
			}
			vals = append(vals, tsm1.NewValue(t, v))
		}
		entries = append(entries, entry{"cpu,host=server02,region=us-west#!~#usage_system", "float", []tsm1.Values{vals}})
	}
	// float split across multiple blocks
	{
		var blocks []tsm1.Values
		t := base
		for b := 0; b < 3; b++ {
			var vals tsm1.Values
			for i := 0; i < 1000; i++ {
				vals = append(vals, tsm1.NewValue(t, float64(r.Intn(100))/4))
				t += 1e9
			}
			blocks = append(blocks, vals)
		}
		entries = append(entries, entry{"disk,device=sda1,path=/#!~#used_percent", "float", blocks})
	}
	// single point float
	entries = append(entries, entry{"single#!~#value", "float", []tsm1.Values{{tsm1.NewValue(base, 42.5)}}})

	// --- integers: RLE values (constant delta), simple8b, uncompressed (huge), negative timestamps
	{
		var vals tsm1.Values
		for i, t := range ts(base, 1e9, 200) {
			vals = append(vals, tsm1.NewValue(t, int64(1000+i*5)))
		}
		entries = append(entries, entry{"mem,host=server01#!~#counter_rle", "integer", []tsm1.Values{vals}})
	}
	{
		var vals tsm1.Values
		for _, t := range ts(base, 1e9, 200) {
			vals = append(vals, tsm1.NewValue(t, int64(r.Intn(2000)-1000)))
		}
		entries = append(entries, entry{"mem,host=server01#!~#free_simple8b", "integer", []tsm1.Values{vals}})
	}
	{
		vals := tsm1.Values{
			tsm1.NewValue(base, int64(math.MaxInt64)),
			tsm1.NewValue(base+1, int64(math.MinInt64)),
			tsm1.NewValue(base+2, int64(0)),
			tsm1.NewValue(base+3, int64(-9007199254740993)),
			tsm1.NewValue(base+4, int64(9007199254740993)),
		}
		entries = append(entries, entry{"mem,host=server01#!~#huge_uncompressed", "integer", []tsm1.Values{vals}})
	}
	{
		// pre-1970 timestamps with huge irregular gaps (raw timestamps)
		vals := tsm1.Values{
			tsm1.NewValue(-6795364578871345152, int64(1)), // far past
			tsm1.NewValue(-1, int64(2)),
			tsm1.NewValue(0, int64(3)),
			tsm1.NewValue(7000000000000000000, int64(4)),
		}
		entries = append(entries, entry{"history#!~#era", "integer", []tsm1.Values{vals}})
	}

	// --- unsigned
	{
		vals := tsm1.Values{}
		for i, t := range ts(base, 60e9, 50) {
			vals = append(vals, tsm1.NewValue(t, uint64(i)*uint64(1)<<40))
		}
		vals = append(vals, tsm1.NewValue(base+60e9*50, uint64(math.MaxUint64)))
		entries = append(entries, entry{"net,iface=eth0#!~#bytes_recv", "unsigned", []tsm1.Values{vals}})
	}

	// --- booleans
	{
		var vals tsm1.Values
		for _, t := range ts(base, 5e9, 77) {
			vals = append(vals, tsm1.NewValue(t, r.Intn(2) == 1))
		}
		entries = append(entries, entry{"system,host=server01#!~#online", "boolean", []tsm1.Values{vals}})
	}

	// --- strings (snappy)
	{
		strs := []string{"hello", "", "world", "hello", "hello", "unicode ✓ ünïcödé 日本語 🚀", "line\nbreak \"quoted\" \\ backslash"}
		var vals tsm1.Values
		t := base
		for i := 0; i < 60; i++ {
			s := strs[i%len(strs)]
			if i == 59 {
				b := make([]byte, 5000)
				for j := range b {
					b[j] = byte('a' + j%26)
				}
				s = string(b)
			}
			vals = append(vals, tsm1.NewValue(t, s))
			t += int64(r.Intn(100)+1) * 1e3
		}
		entries = append(entries, entry{"logs,app=api,level=info#!~#message", "string", []tsm1.Values{vals}})
	}

	// --- keys needing escapes
	entries = append(entries, entry{`weather\ station,city=New\ York,note=a\,b\=c#!~#temp\ f`, "float", []tsm1.Values{{tsm1.NewValue(base, 71.5), tsm1.NewValue(base+1e9, 72.0)}}})

	sort.Slice(entries, func(i, j int) bool { return entries[i].key < entries[j].key })

	f, err := os.Create(filepath.Join(outDir, "sample.tsm"))
	check(err)
	w, err := tsm1.NewTSMWriter(f)
	check(err)
	var fx fixture
	for _, e := range entries {
		s := series{Key: e.key, Type: e.typ}
		for _, b := range e.blocks {
			check(w.Write([]byte(e.key), b))
			for _, v := range b {
				s.Points = append(s.Points, point{strconv.FormatInt(v.UnixNano(), 10), jsonValue(v.Value())})
			}
		}
		fx.Series = append(fx.Series, s)
	}
	check(w.WriteIndex())
	check(w.Close())

	out, err := json.MarshalIndent(fx, "", "  ")
	check(err)
	check(os.WriteFile(filepath.Join(outDir, "sample.expected.json"), out, 0o644))

	// Empty-index file: header + footer only is not valid for influx; instead a one-series file
	f2, err := os.Create(filepath.Join(outDir, "tiny.tsm"))
	check(err)
	w2, err := tsm1.NewTSMWriter(f2)
	check(err)
	check(w2.Write([]byte("tiny#!~#v"), tsm1.Values{tsm1.NewValue(1, true)}))
	check(w2.WriteIndex())
	check(w2.Close())
	// Hostile-but-valid file: prototype-pollution tag names and NUL bytes in strings.
	f3, err := os.Create(filepath.Join(outDir, "hostile.tsm"))
	check(err)
	w3, err := tsm1.NewTSMWriter(f3)
	check(err)
	check(w3.Write([]byte("evil,__proto__=polluted,constructor=x#!~#msg"), tsm1.Values{
		tsm1.NewValue(1, "nul\x00inside"),
		tsm1.NewValue(2, "\x00"),
	}))
	check(w3.WriteIndex())
	check(w3.Close())
	fmt.Println("ok")
}

func jsonValue(v interface{}) interface{} {
	switch x := v.(type) {
	case int64:
		return strconv.FormatInt(x, 10)
	case uint64:
		return strconv.FormatUint(x, 10)
	case float64:
		if math.IsInf(x, 1) {
			return "Infinity"
		}
		if math.IsInf(x, -1) {
			return "-Infinity"
		}
		if x == 0 && math.Signbit(x) {
			return "-0"
		}
		return x
	}
	return v
}

func check(err error) {
	if err != nil {
		panic(err)
	}
}
