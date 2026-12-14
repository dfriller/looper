// synthetische Gitarrenakkorde (geschrammelt), prüft die Akkorderkennung
require('../src/loop.js'); require('../src/chords.js');
const { detectChords } = globalThis.ChordDetect;
const sr = 44100;
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const midi = m => 440 * 2 ** ((m - 69) / 12);
function pluck(buf, t0, f, dur, amp) {
  const s = Math.round(t0 * sr), n = Math.round(dur * sr);
  for (let i = 0; i < n && s + i < buf.length; i++) {
    const t = i / sr, env = Math.exp(-t * 2.5) * Math.min(1, i / 40);
    let v = 0; for (let h = 1; h <= 8; h++) v += Math.sin(2 * Math.PI * f * h * t) / h * Math.exp(-t * h * 0.8);
    buf[s + i] += amp * env * v;
  }
}
// Gitarrengriffe (MIDI-Töne, tief -> hoch)
const G = {
  C: [48, 52, 55, 60, 64], G: [43, 47, 50, 55, 59, 67], Am: [45, 52, 57, 60, 64], F: [41, 48, 53, 57, 60, 65],
  Em: [40, 47, 52, 55, 59, 64], D: [50, 57, 62, 66], Dm: [50, 57, 62, 65], E: [40, 47, 52, 56, 59, 64],
  A: [45, 52, 57, 61, 64], Hm: [47, 54, 59, 62, 66], Eb: [51, 55, 58, 63], B: [46, 53, 58, 62, 65],
};
const progs = [
  { bpm: 100, bars: ['C', 'G', 'Am', 'F'] },
  { bpm: 120, bars: ['Am', 'F', 'C', 'G'] },
  { bpm: 90, bars: ['G', 'Em', 'C', 'D'] },
  { bpm: 140, bars: ['E', 'A', 'Hm', 'D'] },
  { bpm: 80, bars: ['Dm', 'B', 'F', 'C'] },
  { bpm: 110, bars: ['C', 'C', 'F', 'G'], half: 1 },
];
let ok = 0, tot = 0;
for (const p of progs) {
  const b = 60 / p.bpm, beats = p.bars.length * 4, pre = 0.3;
  const buf = new Float32Array(Math.round((pre + beats * b + 1) * sr));
  for (let i = 0; i < buf.length; i++) buf[i] = (rnd() * 2 - 1) * 0.003;
  for (let k = 0; k < beats * 2; k++) { // Achtel schrammeln
    const ch = G[p.bars[Math.floor(k / 8)]], t = pre + k * b / 2 + (rnd() * 2 - 1) * 0.015;
    const down = k % 2 === 0, amp = (k % 8 === 0 ? 0.25 : down ? 0.18 : 0.1);
    if (!down && rnd() < 0.3) continue;
    (down ? ch : ch.slice().reverse()).forEach((m, i) => pluck(buf, t + i * 0.012, midi(m), 0.9, amp));
  }
  const segs = detectChords(buf, sr, Math.round(pre * sr), Math.round(beats * b * sr), beats);
  const want = []; p.bars.forEach(c => { for (let i = 0; i < 4; i++) want.push(c); });
  const got = []; segs.forEach(s => { for (let i = s.b0; i < s.b1; i++) got.push(s.name); });
  const hit = got.filter((c, i) => c === want[i]).length; ok += hit; tot += beats;
  console.log(`${hit === beats ? 'OK  ' : 'FAIL'} ${p.bars.join(' ')} @${p.bpm}: ${segs.map(s => s.name + '(' + (s.b1 - s.b0) + ')').join(' ')}`);
}
console.log(`Schläge richtig: ${ok}/${tot}`);
