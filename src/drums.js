// Schlagzeug-Begleitung: echte Samples (VCSL, CC0), Grooves, Humanisierung, Mischung
(function (g) {
  // 16 Schritte pro Takt. X Akzent, x normal, o leise, g Ghost-Note
  const V = { X: 1, x: 0.78, o: 0.5, g: 0.22 };
  const STYLES = {
    pop:     { name: 'Pop/Rock', K: 'X.......X.x.....', S: '....X.......X..g', H: 'X.o.x.o.X.o.x.o.',
               swing: 0 },
    ballade: { name: 'Ballade', K: 'X.........x.....', R: '....x.......x...', H: 'x.o.o.o.x.o.o.o.', soft: 0.72, swing: 0 },
    funk:    { name: 'Funk', K: 'X.....x...x..x..', S: '....X..g.g..X..g', H: 'XoxoXoxoXoxoXoxo', swing: 0.04 },
    shuffle: { name: 'Shuffle', K: 'X.......x.x.....', S: '....X.......X...', H: 'x.o.x.o.x.o.x.o.', swing: 0.33 },
    bossa:   { name: 'Bossa', K: 'X..oX..oX..oX..o', R: 'x..x..x...x..x..', H: 'o.o.o.o.o.o.o.o.', soft: 0.8, swing: 0 },
  };
  // Fill über die letzten zwei Schläge (Schritte 8–15), nur alle 8 Takte
  const FILL_LONG = { S: 'x.oxx.x.', T: '....x.x.', L: '.....x.x' }; // Schritte 8–15 (S/T/L verteilt)
  const KIT = {
    K: { files: ['kk0', 'kk1', 'kk2'], gain: 1.0, pan: 0, choke: 0 },
    S: { files: ['sn1', 'sn2', 'sn3', 'sn4', 'sn5'], gain: 0.62, pan: 0.04 },
    R: { files: ['xs'], gain: 1.3, pan: 0.04 },
    H: { files: ['hh1', 'hh2', 'hh3', 'hh4'], gain: 0.42, pan: 0.28, group: 'hh' },
    O: { files: ['hho'], gain: 0.33, pan: 0.28, group: 'hh' },
    P: { files: ['hhp'], gain: 0.4, pan: 0.28, group: 'hh' },
    T: { files: ['tmh'], gain: 0.55, pan: 0.18 },
    L: { files: ['tml'], gain: 0.6, pan: -0.22 },
    C: { files: ['cr'], gain: 0.42, pan: -0.32 },
  };
  async function loadKit(c, base) {
    const names = [...new Set(Object.values(KIT).flatMap(k => k.files))], bufs = {};
    await Promise.all(names.map(async n => {
      const ab = await (await fetch(base + n + '.mp3')).arrayBuffer();
      const b = await c.decodeAudioData(ab);
      // MP3-Vorlauf/Stille am Anfang entfernen (Encoder-Verzögerung je Browser verschieden)
      const d = b.getChannelData(0); let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v));
      let i = 0; while (i < d.length && Math.abs(d[i]) < pk * 0.02) i++;
      i = Math.max(0, i - 16);
      const t = c.createBuffer(1, d.length - i, b.sampleRate); t.copyToChannel(d.subarray(i), 0);
      bufs[n] = { buf: t, pk };
    }));
    return bufs;
  }
  function makeBus(c, out) {
    const bus = c.createGain(); bus.gain.value = 1;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.006; comp.release.value = 0.12; comp.knee.value = 6;
    const master = c.createGain(); master.gain.value = 0.9;
    bus.connect(comp).connect(master).connect(out);
    // kleiner Raum
    const n = Math.round(0.8 * c.sampleRate), ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += 0.5 * ((Math.random() * 2 - 1) - lp); d[i] = lp * Math.pow(1 - t, 3) * (i < 300 ? i / 300 : 1); } }
    const cv = c.createConvolver(); cv.buffer = ir; const send = c.createGain(); send.gain.value = 0.16;
    bus.connect(send).connect(cv).connect(master);
    return { input: bus, master };
  }
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5;
  function play(c, bus, kit, inst, t, vel, opts) {
    const k = KIT[inst]; if (!k) return;
    const pan = c.createStereoPanner(); pan.pan.value = k.pan;
    const gn = c.createGain();
    {
      const n = k.files.length;
      let li = Math.round(Math.pow(vel, 1.3) * (n - 1));
      if (n > 2 && Math.random() < 0.5) li = Math.max(0, Math.min(n - 1, li + (Math.random() < 0.5 ? -1 : 1)));
      const s = kit[k.files[li]], src = c.createBufferSource(); src.buffer = s.buf;
      src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.012; // minimal andere Stimmung je Schlag
      // Schichten tragen die Dynamik; Gain gleicht nur fein an
      const ref = Math.max(...k.files.map(f => kit[f].pk));
      gn.gain.value = k.gain * (0.55 + 0.45 * vel) * Math.min(3, Math.pow(ref / s.pk, 0.35));
      src.connect(gn); src.start(t);
      if (opts.track) opts.track.push(src);
      if (inst === 'K') kickClick(c, t, vel, gn, opts.track);
    }
    gn.connect(pan).connect(bus.input);
  }
  function kickClick(c, t, vel, dest, track) {
    const o = c.createOscillator(), g2 = c.createGain(); o.type = 'triangle';
    o.frequency.setValueAtTime(2600, t); o.frequency.exponentialRampToValueAtTime(600, t + 0.012);
    g2.gain.setValueAtTime(0.18 * vel, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
    o.connect(g2).connect(dest); o.start(t); o.stop(t + 0.03);
    if (track) track.push(o);
  }
  // Plant einen Loop-Durchgang: t0 Start, beat Sekunden pro Schlag, beats Schläge im Loop
  function scheduleLoop(c, bus, kit, styleId, t0, beat, beats, loopIndex, opts = {}) {
    const st = STYLES[styleId], soft = (st.soft || 1) * (opts.level || 1);
    const bars = Math.ceil(beats / 4), steps = beats * 4;
    // alle 8 Takte: Fill am Ende, Crash auf der nächsten Eins (kurze Loops zählen mit)
    const bigFill = ((loopIndex + 1) * bars) % 8 === 0 || bars >= 8;
    const crash = loopIndex > 0 && ((loopIndex * bars) % 8 === 0 || bars >= 8);
    for (let s = 0; s < steps; s++) {
      const p = s % 16, fromEnd = steps - s; // Schritte bis Loopende
      const hits = [];
      const inFillLong = opts.fills !== false && bigFill && fromEnd <= 8 && steps >= 16;
      for (const inst of ['K', 'S', 'R', 'H']) {
        const pat = st[inst]; if (!pat) continue;
        let ch = pat[p];
        if (inFillLong && inst !== 'K' && inst !== 'H') continue;
        if (inFillLong && inst === 'H') ch = '.';
        if (ch !== '.') hits.push([inst, V[ch]]);
      }
      if (inFillLong) { const q = 8 - fromEnd; for (const inst of ['S', 'T', 'L']) { const ch = FILL_LONG[inst][q]; if (ch && ch !== '.') hits.push([inst, V[ch]]); } }
      if (s === 0 && crash) { const i = hits.findIndex(h => h[0] === 'H'); if (i >= 0) hits.splice(i, 1); hits.push(['C', 0.9]); }
      // offene Hi-Hat ab und zu vor der Zwei/Vier (nur Pop/Funk)
      if ((styleId === 'pop' || styleId === 'funk') && (p === 6 || p === 14) && !inFillLong && Math.random() < 0.18) {
        const i = hits.findIndex(h => h[0] === 'H'); if (i >= 0) hits[i] = ['O', hits[i][1]];
      }
      // Swing: jede zweite Sechzehntel (bzw. Achtel bei Shuffle) nach hinten
      let off = 0;
      if (st.swing) { if (styleId === 'shuffle') { if (p % 4 === 2) off = st.swing * beat * 0.5; } else if (p % 2 === 1) off = st.swing * beat * 0.25; }
      for (const [inst, v0] of hits) {
        const jit = (inst === 'K' || inst === 'S' ? 0.004 : 0.007) * gauss();
        const t = Math.max(t0, t0 + s * beat / 4 + off + jit + (inst === 'S' ? 0.004 : 0)); // Snare minimal laid back
        if (opts.notBefore && t < opts.notBefore) continue;
        const vel = Math.max(0.08, Math.min(1, v0 * soft * (1 + 0.1 * gauss())));
        play(c, bus, kit, inst, t, vel, opts);
      }
    }
  }
  g.Drums = { STYLES, KIT, loadKit, makeBus, scheduleLoop };
})(typeof window !== 'undefined' ? window : globalThis);
