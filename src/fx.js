// Sound-Effekte (Extra-Funktion): Presets aus Web-Audio-Bausteinen, ohne Bibliothek
(function (g) {
  const PRESETS = {
    pur: { name: 'Pur' },
    raum: { name: 'Raum', comp: 1, verb: [0.9, 0.22] },
    halle: { name: 'Halle', comp: 1, verb: [3.2, 0.38, 0.025] },
    echo: { name: 'Echo', comp: 1, delay: [0.75, 0.38, 0.3], verb: [1.2, 0.12] },
    ambient: { name: 'Ambient', comp: 1, chorus: [0.35, 0.006, 0.45], delay: [1, 0.5, 0.3], verb: [5.5, 0.55, 0.04], tilt: -4 },
    lofi: { name: 'Lo-Fi', comp: 2, band: [320, 3200], drive: 2.2, chorus: [0.55, 0.0035, 0.6], noise: 0.004, verb: [0.7, 0.12] },
  };
  const irCache = new Map();
  // Nachhall-Impulsantwort: Rauschen mit exponentiellem Abklingen, Höhen klingen schneller ab
  function impulse(c, secs) {
    const key = c.sampleRate + ':' + secs;
    if (irCache.has(key)) return irCache.get(key);
    const n = Math.round(secs * c.sampleRate), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n, a = Math.pow(1 - t, 2.2) * Math.exp(-3 * t);
        const k = 0.25 + 0.7 * (1 - t); // dunkler werdend
        lp += k * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * a * (i < 64 ? i / 64 : 1);
      }
    }
    irCache.set(key, b);
    return b;
  }
  function driveCurve(k) {
    const n = 2048, cu = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cu[i] = Math.tanh(k * x) / Math.tanh(k); }
    return cu;
  }
  // baut die Kette; beat = Sekunden pro Schlag (für tempo-synchrones Echo), amount 0..1.5
  function build(c, id, beat, amount) {
    const p = PRESETS[id] || PRESETS.pur;
    const input = c.createGain(), output = c.createGain(), nodes = [input, output], stops = [];
    const mk = n => (nodes.push(n), n);
    let dry = input;
    if (p.band) {
      const hp = mk(c.createBiquadFilter()); hp.type = 'highpass'; hp.frequency.value = p.band[0];
      const lp = mk(c.createBiquadFilter()); lp.type = 'lowpass'; lp.frequency.value = p.band[1]; lp.Q.value = 0.9;
      dry.connect(hp).connect(lp); dry = lp;
    }
    if (p.drive) {
      const ws = mk(c.createWaveShaper()); ws.curve = driveCurve(p.drive); ws.oversample = '2x';
      const pre = mk(c.createGain()); pre.gain.value = 1.4; const post = mk(c.createGain()); post.gain.value = 0.7;
      dry.connect(pre).connect(ws).connect(post); dry = post;
    }
    if (p.chorus) { // zwei modulierte Verzögerungen, links/rechts gegenläufig
      const [rate, depth, mix] = p.chorus, m = mk(c.createChannelMerger(2)), sum = mk(c.createGain());
      const dryG = mk(c.createGain()); dryG.gain.value = 1 - mix * Math.min(1, amount) * 0.6;
      dry.connect(dryG).connect(sum);
      for (let ch = 0; ch < 2; ch++) {
        const dl = mk(c.createDelay(0.1)); dl.delayTime.value = 0.018 + ch * 0.004;
        const lfo = mk(c.createOscillator()); lfo.frequency.value = rate * (ch ? 1.13 : 1);
        const lg = mk(c.createGain()); lg.gain.value = depth * (ch ? -1 : 1);
        lfo.connect(lg).connect(dl.delayTime); lfo.start(); stops.push(lfo);
        const wg = mk(c.createGain()); wg.gain.value = mix * Math.min(1, amount);
        dry.connect(dl).connect(wg).connect(m, 0, ch);
      }
      m.connect(sum); dry = sum;
    }
    if (p.tilt) {
      const hs = mk(c.createBiquadFilter()); hs.type = 'highshelf'; hs.frequency.value = 3500; hs.gain.value = p.tilt;
      dry.connect(hs); dry = hs;
    }
    let comp = null;
    if (p.comp) {
      comp = mk(c.createDynamicsCompressor());
      comp.threshold.value = p.comp === 2 ? -26 : -20; comp.ratio.value = p.comp === 2 ? 6 : 3;
      comp.attack.value = 0.008; comp.release.value = 0.2; comp.knee.value = 8;
      dry.connect(comp); dry = comp;
    }
    dry.connect(output);
    if (p.delay) { // Echo im Tempo, gefiltert, Ping-Pong
      const [beats, fb, wet] = p.delay, t = Math.min(1.9, beats * beat);
      const l = mk(c.createDelay(2)), r = mk(c.createDelay(2)); l.delayTime.value = t; r.delayTime.value = t;
      const f = mk(c.createBiquadFilter()); f.type = 'lowpass'; f.frequency.value = 2800;
      const fbG = mk(c.createGain()); fbG.gain.value = Math.min(0.75, fb * (0.6 + 0.4 * amount));
      const send = mk(c.createGain()); send.gain.value = wet * amount;
      const m = mk(c.createChannelMerger(2));
      dry.connect(send).connect(f).connect(l); l.connect(r); r.connect(fbG).connect(l);
      l.connect(m, 0, 0); r.connect(m, 0, 1); m.connect(output);
    }
    if (p.verb) {
      const [secs, wet, pre] = p.verb;
      const cv = mk(c.createConvolver()); cv.buffer = impulse(c, secs);
      const send = mk(c.createGain()); send.gain.value = wet * amount;
      let s = dry.connect(send);
      if (pre) { const pd = mk(c.createDelay(0.2)); pd.delayTime.value = pre; s = s.connect(pd); }
      s.connect(cv).connect(output);
    }
    if (p.noise) { // leises Bandrauschen
      const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = mk(c.createBufferSource()); src.buffer = n; src.loop = true;
      const nf = mk(c.createBiquadFilter()); nf.type = 'bandpass'; nf.frequency.value = 1800; nf.Q.value = 0.5;
      const ng = mk(c.createGain()); ng.gain.value = p.noise * amount;
      src.connect(nf).connect(ng).connect(output); src.start(); stops.push(src);
    }
    output.gain.value = p.verb && p.verb[0] > 3 ? 0.85 : 1;
    return {
      input, output,
      dispose() { stops.forEach(s => { try { s.stop(); } catch (e) {} }); nodes.forEach(n => { try { n.disconnect(); } catch (e) {} }); }
    };
  }
  g.LoopFx = { PRESETS, build };
})(typeof window !== 'undefined' ? window : globalThis);
