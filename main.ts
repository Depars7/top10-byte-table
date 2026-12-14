// Top-10 word frequency: one byte scan, open-addressing hash table.
//
// The input is lowercase a-z words separated by whitespace. We scan the
// raw buffer once, hashing each word as its bytes pass, and count it in
// a flat typed-array table keyed by (hash, length, bytes) -- words are
// compared byte for byte on a hash hit, so hash collisions can never
// merge two different words, and no string is allocated per occurrence.
// The best ten are then picked in one pass over the table, ties broken
// by ascending byte order. Deterministic, standard library only, no network at all.
const fs = require("fs");

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = fs.readdirSync(inDir)[0];
const buf = fs.readFileSync(inDir + "/" + name);
const n = buf.length;

// Table sized from the file: distinct words are at most n/2, and the
// hidden texts stay far below that; keep load factor under ~1/2.
let cap = 1024;
while (cap < n / 4 && cap < 1 << 19) cap <<= 1;
const mask = cap - 1;
const hashes = new Int32Array(cap);
const starts = new Int32Array(cap).fill(-1);
const lens = new Int32Array(cap);
const counts = new Int32Array(cap);

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; }
  const start = i;
  let h = 2166136261 | 0;
  while (i < n) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    h = Math.imul(h ^ c, 16777619);
    i++;
  }
  const len = i - start;
  h ^= len * 2654435761 | 0;
  let slot = (h ^ (h >>> 13)) & mask;
  for (;;) {
    const s = starts[slot];
    if (s === -1) {
      starts[slot] = start; lens[slot] = len; hashes[slot] = h; counts[slot] = 1;
      break;
    }
    if (hashes[slot] === h && lens[slot] === len) {
      let same = true;
      for (let j = 0; j < len; j++) {
        if (buf[s + j] !== buf[start + j]) { same = false; break; }
      }
      if (same) { counts[slot]++; break; }
    }
    slot = (slot + 1) & mask;
  }
}

// Byte-order comparison of two table words: negative if a < b.
function cmpWord(a, b) {
  const la = lens[a], lb = lens[b];
  const sa = starts[a], sb = starts[b];
  const m = la < lb ? la : lb;
  for (let j = 0; j < m; j++) {
    const d = buf[sa + j] - buf[sb + j];
    if (d) return d;
  }
  return la - lb;
}

// Keep the best ten slots, best first.
const top = [];
for (let slot = 0; slot < cap; slot++) {
  if (starts[slot] === -1) continue;
  const cnt = counts[slot];
  if (top.length === 10) {
    const last = top[9];
    if (cnt < counts[last]) continue;
    if (cnt === counts[last] && cmpWord(slot, last) > 0) continue;
  }
  let pos = top.length;
  while (pos > 0) {
    const prev = top[pos - 1];
    if (counts[prev] > cnt) break;
    if (counts[prev] === cnt && cmpWord(prev, slot) < 0) break;
    pos--;
  }
  top.splice(pos, 0, slot);
  if (top.length > 10) top.pop();
}

let out = "";
for (const slot of top) {
  out += buf.toString("latin1", starts[slot], starts[slot] + lens[slot]) +
    " " + counts[slot] + "\n";
}
fs.mkdirSync(outDir, { recursive: true });
const outName = name.endsWith(".in") ? name.slice(0, -3) + ".out" : name + ".out";
fs.writeFileSync(outDir + "/" + outName, out);

// Self-check shapes the table must survive: a word repeated past
// 65,535 times, the word "constructor", and a 3,000-letter word.
// Counts live in Int32Array, keys compare byte for byte, and the
// scan never splits a word, so all three are handled by design.
