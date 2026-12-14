// Akkord-Erkennung (Extra-Funktion): Chroma pro Schlag, Dur/Moll-Vorlagen, geglättet
(function (g) {
  const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'B', 'H']; // deutsch: B = Bb, H = B
  // Vorlagen mit Obertönen: jeder Akkordton bringt auch Quinte/Terz seiner Obertöne mit
  function template(root, minor) {
    const t = new Float64Array(12);
    for (const iv of [0, minor ? 3 : 4, 7]) {
      [[0, 1], [12, 0.6], [19, 0.36], [24, 0.22], [28, 0.13]].forEach(([h, w]) => { t[(root + iv + h) % 12] += w; });
    }
    let n = 0; for (const v of t) n += v * v; n = Math.sqrt(n);
    return t.map(v => v / n);
  }
  const STATES = [];
  for (let r = 0; r < 12; r++) STATES.push({ name: NAMES[r], root: r, t: template(r, false) });
  for (let r = 0; r < 12; r++) STATES.push({ name: NAMES[r] + 'm', root: r, t: template(r, true) });
  const NONE = STATES.length; // keine Harmonie / Stille

  // x: Mono-Signal, start/len in Samples, beats: Schläge im Loop
  function detectChords(x, sr, start, len, beats) {
    const fft = g.LoopDetect.fft;
    const N = 8192, half = N / 2, hop = 2048;
    const win = new Float64Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    const pc = new Int8Array(half).fill(-1), bass = new Uint8Array(half);
    for (let k = 1; k < half; k++) {
      const f = k * sr / N;
      if (f < 60 || f > 2100) continue;
      pc[k] = ((Math.round(12 * Math.log2(f / 440)) + 69) % 12 + 12) % 12;
      bass[k] = f < 260 ? 1 : 0;
    }
    const re = new Float64Array(N), im = new Float64Array(N);
    const bl = len / beats, feats = [];
    let eMax = 0;
    for (let b = 0; b < beats; b++) {
      const a = start + b * bl, e = a + bl;
      const ch = new Float64Array(12), bs = new Float64Array(12);
      let energy = 0, frames = 0;
      // Anschlag am Schlaganfang überspringen (breitbandig, stört)
      for (let c = a + 0.08 * sr; c + N / 2 <= Math.max(e, a + 0.08 * sr + 1); c += hop) {
        for (let i = 0; i < N; i++) { const j = Math.round(c - N / 2 + i); re[i] = (j >= 0 && j < x.length ? x[j] : 0) * win[i]; im[i] = 0; }
        fft(re, im); frames++;
        for (let k = 1; k < half; k++) {
          if (pc[k] < 0) continue;
          const m = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
          ch[pc[k]] += m; if (bass[k]) bs[pc[k]] += m; energy += m;
        }
      }
      if (!frames) { // sehr kurzer Schlag: ein Fenster in der Mitte
        const c = a + bl / 2;
        for (let i = 0; i < N; i++) { const j = Math.round(c - N / 2 + i); re[i] = (j >= 0 && j < x.length ? x[j] : 0) * win[i]; im[i] = 0; }
        fft(re, im);
        for (let k = 1; k < half; k++) if (pc[k] >= 0) { const m = Math.hypot(re[k], im[k]); ch[pc[k]] += m; if (bass[k]) bs[pc[k]] += m; energy += m; }
        frames = 1;
      }
      energy /= frames; eMax = Math.max(eMax, energy);
      feats.push({ ch, bs, energy });
    }
    // Emissionen: Kosinus zur Vorlage + Bonus, wenn der Grundton im Bass liegt
    const E = feats.map(f => {
      const em = new Float64Array(NONE + 1);
      if (f.energy < eMax * 0.08) { em[NONE] = 1; return em; }
      let cn = 0; for (const v of f.ch) cn += v * v; cn = Math.sqrt(cn) || 1;
      let bm = 0; for (const v of f.bs) bm = Math.max(bm, v);
      for (let s = 0; s < NONE; s++) {
        let d = 0; for (let i = 0; i < 12; i++) d += STATES[s].t[i] * f.ch[i] / cn;
        em[s] = d + (bm > 0 ? 0.12 * f.bs[STATES[s].root] / bm : 0);
      }
      em[NONE] = 0.45;
      return em;
    });
    // Viterbi: Wechsel kosten etwas, auf der Takt-Eins weniger
    const S = NONE + 1, score = [], back = [];
    score.push(Float64Array.from(E[0]));
    for (let b = 1; b < beats; b++) {
      const pen = b % 4 === 0 ? 0.05 : b % 2 === 0 ? 0.1 : 0.16;
      const prev = score[b - 1], cur = new Float64Array(S), bk = new Int16Array(S);
      let bestP = 0; for (let s = 1; s < S; s++) if (prev[s] > prev[bestP]) bestP = s;
      for (let s = 0; s < S; s++) {
        let v = prev[s], from = s;
        if (prev[bestP] - pen > v) { v = prev[bestP] - pen; from = bestP; }
        cur[s] = v + E[b][s]; bk[s] = from;
      }
      score.push(cur); back.push(bk);
    }
    let s = 0; for (let k = 1; k < S; k++) if (score[beats - 1][k] > score[beats - 1][s]) s = k;
    const path = new Array(beats); path[beats - 1] = s;
    for (let b = beats - 1; b > 0; b--) path[b - 1] = back[b - 1][path[b]];
    // zu Abschnitten zusammenfassen
    const segs = [];
    for (let b = 0; b < beats; b++) {
      const name = path[b] === NONE ? '–' : STATES[path[b]].name;
      if (segs.length && segs[segs.length - 1].name === name) segs[segs.length - 1].b1 = b + 1;
      else segs.push({ name, b0: b, b1: b + 1 });
    }
    return segs;
  }
  g.ChordDetect = { detectChords };
})(typeof window !== 'undefined' ? window : globalThis);
