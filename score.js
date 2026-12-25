(() => {
  'use strict';

  /* ============================================================
     CHOCOCAKE · MELODY SCORE STUDIO
     Pure-JS, zero-dependency audio-to-treble-clef workbench:
       1) Mic recording (with optional metronome + live tuner)
       2) Audio upload + interactive waveform range trimmer
       3) YIN pitch detection + vibrato smoothing + onset splitting
       4) Auto BPM/Key detection + beat quantization + treble range helper
       5) Crisp SVG treble-clef renderer + click-to-edit + text notation
       6) Warm Web Audio synth playback + MIDI / SVG / Print
     ============================================================ */

  const TREBLE_MIN_MIDI = 55; // G3 (comfortable lower boundary on treble clef)
  const TREBLE_MAX_MIDI = 96; // C7

  const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const SHARP_SPELLING = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]];
  const FLAT_SPELLING = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
  const SHARP_ORDER_LETTERS = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
  const FLAT_ORDER_LETTERS = [6, 2, 5, 1, 4, 0, 3];  // B E A D G C F
  const SHARP_TREBLE_STEPS = [38, 35, 39, 36, 33, 37, 34]; // F5 C5 G5 D5 A4 E5 B4
  const FLAT_TREBLE_STEPS = [34, 37, 33, 36, 32, 35, 31];  // B4 E5 A4 D5 G4 C5 F4

  const KEYS = [
    { id: 'C',  label: 'C 大调',      pc: 0,  fifths: 0,  flats: false },
    { id: 'G',  label: 'G 大调 (1♯)', pc: 7,  fifths: 1,  flats: false },
    { id: 'D',  label: 'D 大调 (2♯)', pc: 2,  fifths: 2,  flats: false },
    { id: 'A',  label: 'A 大调 (3♯)', pc: 9,  fifths: 3,  flats: false },
    { id: 'E',  label: 'E 大调 (4♯)', pc: 4,  fifths: 4,  flats: false },
    { id: 'B',  label: 'B 大调 (5♯)', pc: 11, fifths: 5,  flats: false },
    { id: 'F',  label: 'F 大调 (1♭)', pc: 5,  fifths: -1, flats: true  },
    { id: 'Bb', label: 'B♭ 大调 (2♭)', pc: 10, fifths: -2, flats: true  },
    { id: 'Eb', label: 'E♭ 大调 (3♭)', pc: 3,  fifths: -3, flats: true  },
    { id: 'Ab', label: 'A♭ 大调 (4♭)', pc: 8,  fifths: -4, flats: true  },
    { id: 'Db', label: 'D♭ 大调 (5♭)', pc: 1,  fifths: -5, flats: true  }
  ];
  const KEY_MAP = Object.fromEntries(KEYS.map(k => [k.id, k]));
  const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const TIME_SIGS = {
    '4/4': { beats: 4, unit: 4 },
    '3/4': { beats: 3, unit: 4 },
    '2/4': { beats: 2, unit: 4 },
    '6/8': { beats: 3, unit: 8, top: 6, bottom: 8 } // 6 eighth notes = 3 quarter beats
  };
  const TICKS_PER_BEAT = 192; // Exact integer ticks for whole..64th, single/double dots, and all triplets!
  const DURATION_BASES = [1, 2, 4, 8, 16, 32, 64];
  const DURATION_NAMES = { 1: '全音符', 2: '二分', 4: '四分', 8: '八分', 16: '十六分', 32: '三十二分', 64: '六十四分' };
  const DYNAMICS = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sfz'];
  const DYNAMIC_GAIN = { ppp: 0.045, pp: 0.075, p: 0.105, mp: 0.135, mf: 0.165, f: 0.21, ff: 0.26, fff: 0.31, sfz: 0.28 };
  const DYNAMIC_VEL = { ppp: 24, pp: 40, p: 56, mp: 72, mf: 88, f: 104, ff: 118, fff: 126, sfz: 122 };
  const ARTICULATIONS = ['staccato', 'accent', 'tenuto', 'marcato', 'fermata'];
  const VALID_DURS = [6, 4, 3.5, 3, 2, 1.75, 1.5, 1, 0.875, 0.75, 0.5, 0.4375, 0.375, 0.25, 0.1875, 0.125, 0.0625];
  const JIANPU_SHARP = ['1', '♯1', '2', '♯2', '3', '4', '♯4', '5', '♯5', '6', '♭7', '7'];

  // Exact tick calculation for any (base, dots, tuplet)
  function rhythmToTicks(base, dots, tuplet) {
    const b = DURATION_BASES.includes(Number(base)) ? Number(base) : 4;
    const d = dots === 2 ? 2 : (dots === 1 ? 1 : 0);
    const t = tuplet === 3 ? 3 : 0;
    let ticks = (4 * TICKS_PER_BEAT) / b; // 768, 384, 192, 96, 48, 24, 12
    if (d === 1) ticks = Math.round(ticks * 1.5);
    else if (d === 2) ticks = Math.round(ticks * 1.75);
    if (t === 3) ticks = Math.round((ticks * 2) / 3);
    return Math.max(8, ticks);
  }
  function rhythmToBeats(base, dots, tuplet) {
    return rhythmToTicks(base, dots, tuplet) / TICKS_PER_BEAT;
  }
  // All canonical (base, dots, tuplet) templates sorted by ticks descending for clean inference & decomposition
  const RHYTHM_CATALOG = (() => {
    const list = [];
    DURATION_BASES.forEach(base => {
      [0, 1, 2].forEach(dots => {
        if (base === 64 && dots === 2) return; // avoid non-integer 12*1.75
        list.push({ base, dots, tuplet: 0, ticks: rhythmToTicks(base, dots, 0) });
      });
      if (base >= 2) {
        list.push({ base, dots: 0, tuplet: 3, ticks: rhythmToTicks(base, 0, 3) });
      }
    });
    return list.sort((a, b) => b.ticks - a.ticks || a.tuplet - b.tuplet || a.dots - b.dots);
  })();
  const NON_TUPLET_CATALOG = RHYTHM_CATALOG.filter(r => r.tuplet === 0);

  function inferRhythmFromBeats(beats) {
    const target = Math.max(8, Math.round((Number(beats) || 1) * TICKS_PER_BEAT));
    let best = RHYTHM_CATALOG[0];
    let bestErr = Infinity;
    for (let i = 0; i < RHYTHM_CATALOG.length; i++) {
      const r = RHYTHM_CATALOG[i];
      const err = Math.abs(r.ticks - target) + (r.tuplet ? 0.25 : 0) + (r.dots === 2 ? 0.15 : 0);
      if (err < bestErr) { bestErr = err; best = r; }
    }
    return { base: best.base, dots: best.dots, tuplet: best.tuplet, beats: best.ticks / TICKS_PER_BEAT };
  }

  function normalizeEvent(ev) {
    if (!ev) return { midi: null, base: 4, dots: 0, tuplet: 0, beats: 1, dyn: '', hairpin: '', artic: '', slur: false, tie: false, bow: '', finger: '' };
    const hasExplicitBase = DURATION_BASES.includes(Number(ev.base));
    let base, dots, tuplet, beats;
    if (hasExplicitBase) {
      base = Number(ev.base);
      dots = ev.dots === 2 ? (base === 64 ? 1 : 2) : (ev.dots === 1 ? 1 : 0);
      tuplet = ev.tuplet === 3 && base >= 2 ? 3 : 0;
      beats = rhythmToBeats(base, dots, tuplet);
    } else {
      const inf = inferRhythmFromBeats(ev.beats);
      base = inf.base; dots = inf.dots; tuplet = inf.tuplet; beats = inf.beats;
    }
    return {
      midi: (ev.midi === null || ev.midi === undefined) ? null : Math.max(24, Math.min(108, Math.round(ev.midi))),
      base,
      dots,
      tuplet,
      beats,
      dyn: DYNAMICS.includes(ev.dyn) ? ev.dyn : '',
      hairpin: (ev.hairpin === 'cresc' || ev.hairpin === 'dim') ? ev.hairpin : '',
      artic: ARTICULATIONS.includes(ev.artic) ? ev.artic : '',
      slur: !!ev.slur,
      tie: !!ev.tie,
      bow: (ev.bow === 'down' || ev.bow === 'up') ? ev.bow : '',
      finger: ['0', '1', '2', '3', '4'].includes(String(ev.finger || '')) ? String(ev.finger) : ''
    };
  }

  function formatRhythmLabel(ev) {
    const e = normalizeEvent(ev);
    let txt = DURATION_NAMES[e.base] || `${e.base}分`;
    if (e.dots === 1) txt = '附点' + txt;
    else if (e.dots === 2) txt = '双附点' + txt;
    if (e.tuplet === 3) txt += '三连音';
    return txt;
  }

  // Public-domain melody preset (Ode to Joy in D Major)
  const DEMO_MELODY = {
    title: '欢乐颂（D 大调示例）',
    bpm: 108,
    timeSig: '4/4',
    keyId: 'D',
    events: [
      { midi: 66, beats: 1 }, { midi: 66, beats: 1 }, { midi: 67, beats: 1 }, { midi: 69, beats: 1 },
      { midi: 69, beats: 1 }, { midi: 67, beats: 1 }, { midi: 66, beats: 1 }, { midi: 64, beats: 1 },
      { midi: 62, beats: 1 }, { midi: 62, beats: 1 }, { midi: 64, beats: 1 }, { midi: 66, beats: 1 },
      { midi: 66, beats: 1.5 }, { midi: 64, beats: 0.5 }, { midi: 64, beats: 2 },
      { midi: 66, beats: 1 }, { midi: 66, beats: 1 }, { midi: 67, beats: 1 }, { midi: 69, beats: 1 },
      { midi: 69, beats: 1 }, { midi: 67, beats: 1 }, { midi: 66, beats: 1 }, { midi: 64, beats: 1 },
      { midi: 62, beats: 1 }, { midi: 62, beats: 1 }, { midi: 64, beats: 1 }, { midi: 66, beats: 1 },
      { midi: 64, beats: 1.5 }, { midi: 62, beats: 0.5 }, { midi: 62, beats: 2 }
    ]
  };

  /* ---------------- Music theory helpers ---------------- */
  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  function freqToMidiFloat(freq) {
    return 69 + 12 * Math.log2(freq / 440);
  }
  function keyAlterations(keyObj) {
    const alt = [0, 0, 0, 0, 0, 0, 0];
    if (keyObj.fifths > 0) {
      for (let i = 0; i < keyObj.fifths; i++) alt[SHARP_ORDER_LETTERS[i]] = 1;
    } else if (keyObj.fifths < 0) {
      for (let i = 0; i < -keyObj.fifths; i++) alt[FLAT_ORDER_LETTERS[i]] = -1;
    }
    return alt;
  }
  function midiToSpell(midi, preferFlats) {
    const m = Math.round(midi);
    const octave = Math.floor(m / 12) - 1;
    const pc = ((m % 12) + 12) % 12;
    const pair = preferFlats ? FLAT_SPELLING[pc] : SHARP_SPELLING[pc];
    const letterIdx = pair[0];
    const acc = pair[1];
    return {
      midi: m,
      octave,
      letterIdx,
      letter: LETTERS[letterIdx],
      acc,
      step: octave * 7 + letterIdx,
      name: LETTERS[letterIdx] + (acc === 1 ? '♯' : acc === -1 ? '♭' : '') + octave,
      ascii: LETTERS[letterIdx] + (acc === 1 ? '#' : acc === -1 ? 'b' : '') + octave
    };
  }
  function jianpuLabel(midi, keyObj) {
    const pc = ((Math.round(midi) - keyObj.pc) % 12 + 12) % 12;
    return JIANPU_SHARP[pc];
  }
  function detectKey(notes) {
    const weights = new Array(12).fill(0);
    notes.forEach(n => {
      if (n.midi === null || n.midi === undefined) return;
      const pc = ((Math.round(n.midi) % 12) + 12) % 12;
      weights[pc] += Math.max(0.1, n.durationSec || n.beats || 1);
    });
    const total = weights.reduce((a, b) => a + b, 0);
    if (!total) return KEY_MAP.C;
    let best = KEY_MAP.C;
    let bestScore = -Infinity;
    KEYS.forEach(k => {
      let score = 0;
      for (let i = 0; i < 12; i++) score += weights[(k.pc + i) % 12] * MAJOR_PROFILE[i];
      // Slight preference for fewer accidentals on ties
      score -= Math.abs(k.fifths) * total * 0.08;
      if (score > bestScore) { bestScore = score; best = k; }
    });
    return best;
  }
  function parseNoteToken(token) {
    const t = token.trim();
    if (!t) return null;
    // Support extended markers: D4/8.t~@mf!stac^down#2 or simple D4/4
    const segs = t.split('/');
    const pitchPart = segs[0];
    const restPart = segs[1] || '4';

    let dyn = '', hairpin = '', artic = '', bow = '', finger = '', tie = false, slur = false;
    // Extract optional suffix annotations from restPart
    let durRaw = restPart;
    const dynM = /@(ppp|pp|mp|mf|p|fff|ff|f|sfz|<|>)/i.exec(durRaw);
    if (dynM) {
      const v = dynM[1].toLowerCase();
      if (v === '<') hairpin = 'cresc';
      else if (v === '>') hairpin = 'dim';
      else dyn = v;
      durRaw = durRaw.replace(dynM[0], '');
    }
    const artM = /!(stac|acc|ten|marc|ferm)/i.exec(durRaw);
    if (artM) {
      const map = { stac: 'staccato', acc: 'accent', ten: 'tenuto', marc: 'marcato', ferm: 'fermata' };
      artic = map[artM[1].toLowerCase()] || '';
      durRaw = durRaw.replace(artM[0], '');
    }
    const bowM = /\^(down|up)/i.exec(durRaw);
    if (bowM) { bow = bowM[1].toLowerCase(); durRaw = durRaw.replace(bowM[0], ''); }
    const finM = /#([0-4])/.exec(durRaw);
    if (finM) { finger = finM[1]; durRaw = durRaw.replace(finM[0], ''); }
    if (durRaw.includes('~')) { tie = true; durRaw = durRaw.replace(/~/g, ''); }
    if (durRaw.includes('(') || durRaw.includes(')')) { slur = true; durRaw = durRaw.replace(/[()]/g, ''); }

    const dm = /^(1|2|4|8|16|32|64)(\.\.|\.)?(t)?$/i.exec(durRaw.trim());
    let base = 4, dots = 0, tuplet = 0;
    if (dm) {
      base = parseInt(dm[1], 10);
      dots = dm[2] === '..' ? 2 : (dm[2] === '.' ? 1 : 0);
      tuplet = dm[3] ? 3 : 0;
    } else {
      const n = Number(durRaw);
      if (n > 0) {
        const inf = inferRhythmFromBeats(4 / n);
        base = inf.base; dots = inf.dots; tuplet = inf.tuplet;
      }
    }

    let midi = null;
    if (!/^r$/i.test(pitchPart)) {
      const m = /^([A-Ga-g])([#♯b♭]?)(-?\d)$/.exec(pitchPart);
      if (!m) return null;
      const basePc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
      const acc = (m[2] === '#' || m[2] === '♯') ? 1 : (m[2] === 'b' || m[2] === '♭') ? -1 : 0;
      const oct = parseInt(m[3], 10);
      midi = (oct + 1) * 12 + basePc + acc;
      if (midi < 24 || midi > 108) return null;
    }
    return normalizeEvent({ midi, base, dots, tuplet, dyn, hairpin, artic, slur, tie, bow, finger });
  }
  function beatsToCode(beats, ev) {
    const e = ev ? normalizeEvent(ev) : inferRhythmFromBeats(beats);
    return String(e.base) + (e.dots === 2 ? '..' : (e.dots === 1 ? '.' : '')) + (e.tuplet === 3 ? 't' : '');
  }
  function serializeNotation(events, timeSigId, preferFlats) {
    const ts = TIME_SIGS[timeSigId] || TIME_SIGS['4/4'];
    const barTicks = Math.round(ts.beats * TICKS_PER_BEAT);
    const bars = [];
    let cur = [];
    let accTicks = 0;
    const artShort = { staccato: 'stac', accent: 'acc', tenuto: 'ten', marcato: 'marc', fermata: 'ferm' };
    events.forEach(raw => {
      const ev = normalizeEvent(raw);
      const label = ev.midi === null ? 'R' : midiToSpell(ev.midi, preferFlats).ascii;
      let tok = label + '/' + beatsToCode(ev.beats, ev);
      if (ev.tie) tok += '~';
      if (ev.slur) tok += '(';
      if (ev.dyn) tok += '@' + ev.dyn;
      else if (ev.hairpin === 'cresc') tok += '@<';
      else if (ev.hairpin === 'dim') tok += '@>';
      if (ev.artic && artShort[ev.artic]) tok += '!' + artShort[ev.artic];
      if (ev.bow) tok += '^' + ev.bow;
      if (ev.finger) tok += '#' + ev.finger;
      cur.push(tok);
      accTicks += rhythmToTicks(ev.base, ev.dots, ev.tuplet);
      if (accTicks >= barTicks - 1) {
        bars.push(cur.join(' '));
        cur = [];
        accTicks = 0;
      }
    });
    if (cur.length) bars.push(cur.join(' '));
    const lines = [];
    for (let i = 0; i < bars.length; i += 4) lines.push(bars.slice(i, i + 4).join(' | '));
    return lines.join('\n');
  }
  function parseNotationText(text) {
    const cleaned = String(text || '').replace(/[|\r\n]+/g, ' ').trim();
    if (!cleaned) return [];
    const tokens = cleaned.split(/\s+/);
    const out = [];
    tokens.forEach(tok => {
      const ev = parseNoteToken(tok);
      if (ev) out.push(ev);
    });
    return out;
  }

  /* ---------------- DSP: Bandpass + Multi-Candidate YIN + Viterbi ---------------- */
  const SOURCE_PROFILES = {
    treble: { label: '高音乐器（弦乐 / 管乐）', hpHz: 165, lpHz: 2600, minFreq: 175, maxFreq: 2100, minNoteMs: 110 },
    vocal:  { label: '人声 / 通用（清唱哼唱）', hpHz: 80,  lpHz: 2200, minFreq: 85,  maxFreq: 1400, minNoteMs: 115 },
    mixed:  { label: '含轻伴奏片段（强滤波）', hpHz: 230, lpHz: 2400, minFreq: 235, maxFreq: 2100, minNoteMs: 120 }
  };

  function downsample(samples, inRate, targetRate) {
    if (inRate <= targetRate) return { samples, sampleRate: inRate };
    const ratio = inRate / targetRate;
    const outLen = Math.floor(samples.length / ratio);
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = start; j < end; j++) sum += samples[j];
      out[i] = sum / Math.max(1, end - start);
    }
    return { samples: out, sampleRate: targetRate };
  }

  function applyBiquad(samples, sr, type, fc) {
    const clampedFc = Math.max(20, Math.min(sr * 0.45, fc));
    const w0 = (2 * Math.PI * clampedFc) / sr;
    const cos = Math.cos(w0);
    const sin = Math.sin(w0);
    const alpha = sin / (2 * Math.SQRT1_2); // Butterworth Q = 0.7071
    let b0, b1, b2;
    if (type === 'highpass') {
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
    } else {
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
    }
    const a0 = 1 + alpha;
    const a1 = -2 * cos;
    const a2 = 1 - alpha;
    const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0;
    const na1 = a1 / a0, na2 = a2 / a0;

    const out = new Float32Array(samples.length);
    let z1 = 0, z2 = 0;
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i];
      const y = nb0 * x + z1;
      z1 = nb1 * x - na1 * y + z2;
      z2 = nb2 * x - na2 * y;
      out[i] = y;
    }
    return out;
  }

  function filterAudioForPitch(samples, sr, profile) {
    // Remove DC offset first
    let mean = 0;
    for (let i = 0; i < samples.length; i++) mean += samples[i];
    mean /= Math.max(1, samples.length);
    const centered = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) centered[i] = samples[i] - mean;
    const hp = applyBiquad(centered, sr, 'highpass', profile.hpHz);
    return applyBiquad(hp, sr, 'lowpass', profile.lpHz);
  }

  function detectPitchCandidatesYIN(frame, sampleRate, opts) {
    opts = opts || {};
    const minFreq = opts.minFreq || 85;
    const maxFreq = opts.maxFreq || 2100;
    const maxCmnd = opts.maxCmnd || 0.44;
    const half = Math.floor(frame.length / 2);
    const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
    const maxLag = Math.min(half - 1, Math.ceil(sampleRate / minFreq));
    if (maxLag <= minLag) return [];

    // Difference function d(tau)
    const diff = new Float32Array(maxLag + 1);
    for (let tau = 1; tau <= maxLag; tau++) {
      let sum = 0;
      for (let i = 0; i < half; i++) {
        const d = frame[i] - frame[i + tau];
        sum += d * d;
      }
      diff[tau] = sum;
    }

    // Cumulative mean normalized difference d'(tau)
    const cmnd = new Float32Array(maxLag + 1);
    cmnd[0] = 1;
    let running = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
      running += diff[tau];
      cmnd[tau] = running > 0 ? (diff[tau] * tau) / running : 1;
    }

    // Gather all local minima below maxCmnd
    const cands = [];
    for (let tau = minLag; tau <= maxLag; tau++) {
      const val = cmnd[tau];
      if (val >= maxCmnd) continue;
      const left = tau > minLag ? cmnd[tau - 1] : 1;
      const right = tau < maxLag ? cmnd[tau + 1] : 1;
      if (val <= left && val <= right) {
        let refined = tau;
        if (tau > minLag && tau < maxLag) {
          const denom = 2 * (2 * val - right - left);
          if (Math.abs(denom) > 1e-9) refined = tau + (right - left) / denom;
        }
        const freq = sampleRate / refined;
        if (isFinite(freq) && freq >= minFreq && freq <= maxFreq) {
          cands.push({ tau: refined, freq, midi: freqToMidiFloat(freq), cmnd: val, effCmnd: val });
        }
      }
    }

    // Disambiguate octave harmonics (tau/2) vs sub-harmonics (2*tau, 3*tau):
    //   Case 1 (true fundamental at c.tau, sub-harmonic ghost at c2.tau = m*c.tau):
    //     c.cmnd is already clean (c2.cmnd is NOT dramatically deeper) -> penalize sub-harmonic c2!
    //   Case 2 (strong 2nd/3rd harmonic at c.tau, true fundamental at c2.tau = m*c.tau):
    //     c2.cmnd is dramatically deeper than c.cmnd -> penalize upper harmonic c!
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      for (let mult = 2; mult <= 3; mult++) {
        const targetTau = c.tau * mult;
        const tol = Math.max(2, targetTau * 0.045);
        for (let j = i + 1; j < cands.length; j++) {
          const c2 = cands[j];
          if (Math.abs(c2.tau - targetTau) <= tol) {
            if (c2.cmnd < c.cmnd * 0.65 && c.cmnd > 0.04 && c2.cmnd < 0.25) {
              // c2 is true fundamental, c is 2nd/3rd harmonic
              c.effCmnd = Math.min(1, c.effCmnd + 0.32);
            } else if (c.cmnd <= c2.cmnd + 0.06) {
              // c is already clean, c2 is a false sub-harmonic (octave/12th down ghost)
              c2.effCmnd = Math.min(1, c2.effCmnd + 0.36);
            }
            break;
          }
        }
      }
    }

    cands.sort((a, b) => a.effCmnd - b.effCmnd);
    return cands.slice(0, 5);
  }

  function detectPitchYIN(frame, sampleRate, opts) {
    opts = opts || {};
    const threshold = opts.threshold || 0.22;
    const cands = detectPitchCandidatesYIN(frame, sampleRate, {
      minFreq: opts.minFreq || 85,
      maxFreq: opts.maxFreq || 2100,
      maxCmnd: Math.max(0.42, threshold * 1.6)
    });
    if (!cands.length) return null;
    // Prefer lowest-lag (highest fundamental) candidate among those passing threshold,
    // AFTER harmonic suppression has already penalized 2nd/3rd harmonics.
    const valid = cands.filter(c => c.effCmnd < threshold).sort((a, b) => a.tau - b.tau);
    const pick = valid.length ? valid[0] : (cands[0].effCmnd < threshold * 1.35 ? cands[0] : null);
    if (!pick) return null;
    return { freq: pick.freq, clarity: Math.max(0, 1 - pick.cmnd) };
  }

  function viterbiPitchTrack(frameCandidates, rmsArr, rmsFloor) {
    const T = frameCandidates.length;
    if (!T) return [];
    const dpCosts = new Array(T);
    const backPtr = new Array(T);
    const statesList = new Array(T);

    for (let t = 0; t < T; t++) {
      const states = [];
      if (rmsArr[t] >= rmsFloor) {
        frameCandidates[t].forEach(c => states.push({ midi: c.midi, effCmnd: c.effCmnd }));
      }
      states.push({ midi: null, effCmnd: 1 }); // unvoiced state is always last
      statesList[t] = states;
      dpCosts[t] = new Float64Array(states.length);
      backPtr[t] = new Int32Array(states.length);

      const loud = rmsArr[t] > rmsFloor * 1.6;
      for (let s = 0; s < states.length; s++) {
        const st = states[s];
        const emit = st.midi === null
          ? (loud ? 0.72 : 0.30)
          : (st.effCmnd * 2.45);
        if (t === 0) {
          dpCosts[t][s] = emit;
          backPtr[t][s] = -1;
        } else {
          const prevStates = statesList[t - 1];
          const prevCosts = dpCosts[t - 1];
          let bestCost = Infinity;
          let bestPrev = 0;
          for (let p = 0; p < prevStates.length; p++) {
            const pst = prevStates[p];
            let trans = 0;
            if (pst.midi === null && st.midi === null) {
              trans = 0;
            } else if (pst.midi === null || st.midi === null) {
              trans = 0.34; // discourage single-frame dropouts/blips
            } else {
              const diff = Math.abs(st.midi - pst.midi);
              if (diff <= 1.2) trans = 0.03 * diff; // vibrato / stepwise
              else if (Math.abs(diff - 12) < 1.35) trans = 1.65; // suppress octave jump
              else if (Math.abs(diff - 19) < 1.35) trans = 1.30; // suppress 12th jump
              else trans = 0.14 + 0.05 * Math.min(diff, 18);
            }
            const total = prevCosts[p] + trans + emit;
            if (total < bestCost) { bestCost = total; bestPrev = p; }
          }
          dpCosts[t][s] = bestCost;
          backPtr[t][s] = bestPrev;
        }
      }
    }

    // Backtrack optimal path
    let curIdx = 0;
    let minFinal = Infinity;
    for (let s = 0; s < dpCosts[T - 1].length; s++) {
      if (dpCosts[T - 1][s] < minFinal) { minFinal = dpCosts[T - 1][s]; curIdx = s; }
    }
    const out = new Array(T).fill(null);
    for (let t = T - 1; t >= 0; t--) {
      out[t] = statesList[t][curIdx].midi;
      curIdx = backPtr[t][curIdx];
      if (curIdx < 0) break;
    }
    return out;
  }

  function estimateTuningOffset(midiFrames) {
    let sumSin = 0, sumCos = 0, count = 0;
    for (let i = 0; i < midiFrames.length; i++) {
      const m = midiFrames[i];
      if (m === null) continue;
      const angle = 2 * Math.PI * m;
      sumSin += Math.sin(angle);
      sumCos += Math.cos(angle);
      count++;
    }
    if (count < 12) return 0;
    const R = Math.hypot(sumSin, sumCos) / count;
    if (R < 0.35) return 0; // inconsistent tuning -> don't bias
    return Math.atan2(sumSin, sumCos) / (2 * Math.PI); // in [-0.5, 0.5) semitones
  }

  function medianOf(arr) {
    const s = arr.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function estimateBpm(rawNotes) {
    if (!rawNotes || rawNotes.length < 3) return 100;
    const scores = new Map();
    for (let bpm = 60; bpm <= 160; bpm += 2) scores.set(bpm, 0);
    // Score both inter-onset intervals and note durations
    const intervals = [];
    for (let i = 0; i < rawNotes.length; i++) {
      if (rawNotes[i].durationSec >= 0.14 && rawNotes[i].durationSec <= 2.4) {
        intervals.push({ dt: rawNotes[i].durationSec, w: 0.7 });
      }
      if (i > 0) {
        const ioi = rawNotes[i].startSec - rawNotes[i - 1].startSec;
        if (ioi >= 0.14 && ioi <= 2.4) intervals.push({ dt: ioi, w: 1.3 });
      }
    }
    intervals.forEach(({ dt, w }) => {
      for (let bpm = 60; bpm <= 160; bpm += 2) {
        const beatSec = 60 / bpm;
        const ratio = dt / beatSec;
        const nearest = Math.round(ratio * 2) / 2;
        if (nearest >= 0.5 && nearest <= 2.5) {
          const err = Math.abs(ratio - nearest);
          if (err < 0.14) {
            const quarterBonus = (nearest === 1 || nearest === 2) ? 1.15 : 1.0;
            scores.set(bpm, scores.get(bpm) + w * quarterBonus * (1 - err / 0.14));
          }
        }
      }
    });
    let bestBpm = 100;
    let bestScore = -1;
    scores.forEach((sc, bpm) => {
      const prior = 1 - Math.abs(bpm - 102) / 280;
      const total = sc * prior;
      if (total > bestScore) { bestScore = total; bestBpm = bpm; }
    });
    return bestBpm;
  }

  function analyzeAudioSamples(rawSamples, inSampleRate, opts) {
    opts = opts || {};
    const profile = SOURCE_PROFILES[opts.sourceMode] || SOURCE_PROFILES.treble;
    const ds = downsample(rawSamples, inSampleRate, 22050);
    const sr = ds.sampleRate;
    const samples = filterAudioForPitch(ds.samples, sr, profile);
    const frameSize = 2048;
    const hopSize = 256;
    const hopSec = hopSize / sr;
    const sensitivity = opts.sensitivity !== undefined ? Number(opts.sensitivity) : 0.55; // 0..1
    const maxCmnd = 0.28 + sensitivity * 0.22; // 0.28..0.50
    const minNoteSec = (opts.minNoteMs || profile.minNoteMs || 110) / 1000;

    if (samples.length < frameSize) return { notes: [], bpm: 100, key: KEY_MAP.C, tuningCents: 0, contour: [] };

    const numFrames = Math.floor((samples.length - frameSize) / hopSize) + 1;
    const rmsArr = new Float32Array(numFrames);
    const shortRms = new Float32Array(numFrames); // 23ms centered window for crisp bow-change / onset detection
    const shortWin = 512;
    const shortOffset = Math.floor((frameSize - shortWin) / 2);
    let peakRms = 0;
    for (let f = 0; f < numFrames; f++) {
      const off = f * hopSize;
      let sum = 0;
      for (let i = 0; i < frameSize; i++) {
        const v = samples[off + i];
        sum += v * v;
      }
      const r = Math.sqrt(sum / frameSize);
      rmsArr[f] = r;
      if (r > peakRms) peakRms = r;

      let ssum = 0;
      for (let i = 0; i < shortWin; i++) {
        const v = samples[off + shortOffset + i];
        ssum += v * v;
      }
      shortRms[f] = Math.sqrt(ssum / shortWin);
    }
    if (peakRms < 0.002) return { notes: [], bpm: 100, key: KEY_MAP.C, tuningCents: 0, contour: [] };

    const rmsFloor = Math.max(0.004, peakRms * (0.13 - sensitivity * 0.095));
    const frameCandidates = new Array(numFrames);
    const frameBuf = new Float32Array(frameSize);

    for (let f = 0; f < numFrames; f++) {
      if (shortRms[f] < rmsFloor) {
        frameCandidates[f] = [];
        continue;
      }
      const off = f * hopSize;
      for (let i = 0; i < frameSize; i++) frameBuf[i] = samples[off + i];
      frameCandidates[f] = detectPitchCandidatesYIN(frameBuf, sr, {
        minFreq: profile.minFreq,
        maxFreq: profile.maxFreq,
        maxCmnd
      });
    }

    // Viterbi DP pitch tracking (eliminates octave flips & single-frame dropouts)
    const viterbiFrames = viterbiPitchTrack(frameCandidates, shortRms, rmsFloor);

    // Auto tuning calibration (compensates slightly flat/sharp tuning or singing)
    const tuningOffset = estimateTuningOffset(viterbiFrames);
    const calibrated = viterbiFrames.map(m => (m === null ? null : m - tuningOffset));

    // 5-frame median smoothing to suppress vibrato & transition spikes
    const smoothed = new Array(numFrames).fill(null);
    for (let f = 0; f < numFrames; f++) {
      if (calibrated[f] === null) continue;
      const win = [];
      for (let k = Math.max(0, f - 2); k <= Math.min(numFrames - 1, f + 2); k++) {
        if (calibrated[k] !== null) win.push(calibrated[k]);
      }
      if (win.length >= 2) smoothed[f] = medianOf(win);
    }

    // Valley-then-rise onset detection using crisp 23ms shortRms for repeated same-pitch notes
    const onsets = new Uint8Array(numFrames);
    for (let f = 6; f < numFrames - 1; f++) {
      if (shortRms[f] < rmsFloor * 1.4) continue;
      let dipRms = shortRms[f - 2];
      for (let k = f - 5; k <= f - 2; k++) if (shortRms[k] < dipRms) dipRms = shortRms[k];
      let prevPeak = 0;
      for (let k = Math.max(0, f - 14); k <= f - 4; k++) if (shortRms[k] > prevPeak) prevPeak = shortRms[k];
      if (prevPeak > rmsFloor * 1.4 && dipRms < prevPeak * 0.68 && shortRms[f] > dipRms * 1.45 && shortRms[f] >= shortRms[f - 1]) {
        onsets[f] = 1;
      }
    }

    // Hysteresis segmentation into discrete notes
    const rawNotes = [];
    let segStart = -1;
    let segPitches = [];
    function flushSeg(endFrame) {
      if (segStart < 0 || !segPitches.length) return;
      const dur = (endFrame - segStart) * hopSec;
      if (dur >= minNoteSec) {
        const midi = Math.round(medianOf(segPitches));
        rawNotes.push({ midi, startSec: segStart * hopSec, durationSec: dur });
      }
      segStart = -1;
      segPitches = [];
    }

    for (let f = 0; f < numFrames; f++) {
      const p = smoothed[f];
      if (p === null) {
        flushSeg(f);
        continue;
      }
      if (segStart < 0) {
        segStart = f;
        segPitches = [p];
      } else {
        const curMed = medianOf(segPitches);
        const curDiff = Math.abs(p - curMed);
        const nextP = f + 1 < numFrames ? smoothed[f + 1] : null;
        // Require 2-frame confirmation for pitch transitions (kills slide/bow blips)
        const pitchChanged = curDiff > 0.65 && (nextP === null || Math.abs(nextP - curMed) > 0.55);
        const rearticulated = onsets[f] === 1 && (f - segStart) * hopSec >= minNoteSec * 1.35;
        if (pitchChanged || rearticulated) {
          flushSeg(f);
          segStart = f;
          segPitches = [p];
        } else {
          segPitches.push(p);
        }
      }
    }
    flushSeg(numFrames);

    // Merge tiny micro-gaps (< 55ms) between same-pitch notes ONLY if not separated by an onset dip
    const merged = [];
    rawNotes.forEach(n => {
      const prev = merged[merged.length - 1];
      const gap = prev ? (n.startSec - (prev.startSec + prev.durationSec)) : 1;
      if (prev && prev.midi === n.midi && gap >= 0 && gap < 0.055) {
        prev.durationSec = (n.startSec + n.durationSec) - prev.startSec;
      } else {
        merged.push(Object.assign({}, n));
      }
    });

    const bpm = estimateBpm(merged);
    const key = detectKey(merged);
    const contour = smoothed.map((m, i) => ({ t: i * hopSec, midi: m }));
    return { notes: merged, bpm, key, tuningCents: Math.round(tuningOffset * 100), contour };
  }

  /* ---------------- AI Engine (Spotify Basic Pitch, lazy-loaded) + Melody Skyline ---------------- */
  const BP_BASE = 'assets/ai/basic-pitch';
  let bpInstancePromise = null;

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[data-lazy-src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === '1') return resolve();
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Failed to load ' + src)), { once: true });
        return;
      }
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.dataset.lazySrc = src;
      s.addEventListener('load', () => { s.dataset.loaded = '1'; resolve(); }, { once: true });
      s.addEventListener('error', () => reject(new Error('Failed to load ' + src)), { once: true });
      document.head.appendChild(s);
    });
  }

  async function ensureBasicPitch(onStage) {
    if (bpInstancePromise) return bpInstancePromise;
    bpInstancePromise = (async () => {
      if (!window.tf) {
        if (onStage) onStage('正在加载 AI 推理引擎（仅首次，约 1.1 MB）…');
        await loadScriptOnce(BP_BASE + '/tf.es2017.min.js');
      }
      if (!window.BasicPitchLib) {
        if (onStage) onStage('正在加载 Basic Pitch 模块…');
        await loadScriptOnce(BP_BASE + '/basic-pitch.browser.js');
      }
      if (onStage) onStage('正在加载神经网络权重（约 0.9 MB）…');
      const bp = new window.BasicPitchLib.BasicPitch(BP_BASE + '/model/model.json');
      await bp.model;
      return bp;
    })().catch(err => {
      bpInstancePromise = null;
      throw err;
    });
    return bpInstancePromise;
  }

  function normalizeAudio(samples, targetPeak, maxGain) {
    targetPeak = targetPeak || 0.88;
    maxGain = maxGain || 24; // up to ~+27.6 dB clean digital boost
    if (!samples || !samples.length) return { samples: new Float32Array(0), gain: 1, gainDb: 0 };
    let mean = 0;
    for (let i = 0; i < samples.length; i++) mean += samples[i];
    mean /= samples.length;
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
      const a = Math.abs(samples[i] - mean);
      if (a > peak) peak = a;
    }
    if (peak < 0.0004) return { samples: samples.slice(), gain: 1, gainDb: 0 };
    const gain = peak < targetPeak ? Math.min(maxGain, targetPeak / peak) : 1;
    const out = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const v = (samples[i] - mean) * gain;
      out[i] = v > 1 ? 1 : (v < -1 ? -1 : v);
    }
    return { samples: out, gain, gainDb: gain > 1.01 ? Math.round(20 * Math.log10(gain)) : 0 };
  }

  function extractActiveMono(audioBuf) {
    const ch = audioBuf.numberOfChannels;
    const len = audioBuf.length;
    if (ch <= 1) return audioBuf.getChannelData(0).slice();
    // Pick active channels so a silent stereo channel never halves microphone gain
    const peaks = [];
    for (let c = 0; c < ch; c++) {
      const d = audioBuf.getChannelData(c);
      let p = 0;
      for (let i = 0; i < len; i += 4) {
        const a = Math.abs(d[i]);
        if (a > p) p = a;
      }
      peaks.push(p);
    }
    const maxP = Math.max(...peaks);
    const active = [];
    for (let c = 0; c < ch; c++) if (peaks[c] >= maxP * 0.25) active.push(audioBuf.getChannelData(c));
    if (!active.length) return audioBuf.getChannelData(0).slice();
    if (active.length === 1) return active[0].slice();
    const out = new Float32Array(len);
    const scale = 1 / active.length;
    for (let c = 0; c < active.length; c++) {
      const d = active[c];
      for (let i = 0; i < len; i++) out[i] += d[i] * scale;
    }
    return out;
  }

  async function resampleTo22050(samples, inRate) {
    const targetRate = 22050;
    if (inRate === targetRate) return samples;
    const outLen = Math.max(1, Math.round((samples.length * targetRate) / inRate));
    if (typeof window.OfflineAudioContext === 'function') {
      try {
        const off = new window.OfflineAudioContext(1, outLen, targetRate);
        const buf = off.createBuffer(1, samples.length, inRate);
        buf.getChannelData(0).set(samples);
        const src = off.createBufferSource();
        src.buffer = buf;
        src.connect(off.destination);
        src.start(0);
        const rendered = await off.startRendering();
        return rendered.getChannelData(0);
      } catch (_) { /* fall through to linear resampler */ }
    }
    const out = new Float32Array(outLen);
    const ratio = (samples.length - 1) / Math.max(1, outLen - 1);
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const a = samples[idx] || 0;
      const b = samples[Math.min(samples.length - 1, idx + 1)] || a;
      out[i] = a + (b - a) * frac;
    }
    return out;
  }

  // Polyphonic Basic Pitch notes -> clean monophonic lead melody via 20ms weighted skyline + continuity
  function extractMelodySkyline(bpNotes, opts) {
    opts = opts || {};
    if (!bpNotes || !bpNotes.length) return { notes: [], contour: [] };
    const mode = opts.sourceMode || 'treble';
    const profile = SOURCE_PROFILES[mode] || SOURCE_PROFILES.treble;
    const sensitivity = opts.sensitivity !== undefined ? Number(opts.sensitivity) : 0.55;
    const minMidi = Math.floor(freqToMidiFloat(profile.minFreq));
    const maxMidi = Math.ceil(freqToMidiFloat(profile.maxFreq));
    const minDurSec = (opts.minNoteMs || 70) / 1000;

    // 1) Filter by frequency range, duration, and adaptive amplitude floor
    const inRange = bpNotes.filter(n =>
      n.pitchMidi >= minMidi && n.pitchMidi <= maxMidi && n.durationSeconds >= minDurSec
    );
    if (!inRange.length) return { notes: [], contour: [] };

    let maxAmp = 0;
    inRange.forEach(n => { if (n.amplitude > maxAmp) maxAmp = n.amplitude; });
    const ampFloor = maxAmp * Math.max(0.08, 0.42 - sensitivity * 0.30);
    const filtered = inRange
      .filter(n => n.amplitude >= ampFloor)
      .map((n, idx) => ({
        id: idx,
        midi: Math.round(n.pitchMidi),
        start: Math.max(0, n.startTimeSeconds),
        end: Math.max(0, n.startTimeSeconds + n.durationSeconds),
        amp: n.amplitude
      }))
      .sort((a, b) => a.start - b.start || b.midi - a.midi);
    if (!filtered.length) return { notes: [], contour: [] };

    // 1b) Suppress harmonic overtone ghosts (+12 / +19 / +24 semitones) that start simultaneously
    //     with a much stronger fundamental (common on bowed strings in Basic Pitch output).
    const kept = filtered.filter(b => {
      for (let i = 0; i < filtered.length; i++) {
        const a = filtered[i];
        if (a === b) continue;
        const interval = b.midi - a.midi;
        if (interval !== 12 && interval !== 19 && interval !== 24) continue;
        const overlap = Math.min(a.end, b.end) - Math.max(a.start, b.start);
        if (overlap > 0.06 && Math.abs(b.start - a.start) < 0.12 && b.amp < a.amp * 0.68) {
          return false;
        }
      }
      return true;
    });
    if (!kept.length) return { notes: [], contour: [] };

    // 2) 20ms frame-grid weighted skyline + pitch continuity (keeps lead melody over accompaniment chords)
    const step = 0.02;
    const totalSec = kept.reduce((m, n) => Math.max(m, n.end), 0);
    const numFrames = Math.max(1, Math.ceil(totalSec / step));
    const skylineBias = mode === 'mixed' ? 0.42 : (mode === 'treble' ? 0.28 : 0.20);
    const chosenId = new Int32Array(numFrames).fill(-1);
    const chosenMidi = new Array(numFrames).fill(null);

    let prevNote = null;
    for (let f = 0; f < numFrames; f++) {
      const t = (f + 0.5) * step;
      const active = [];
      for (let i = 0; i < kept.length; i++) {
        const n = kept[i];
        if (n.start > t) break;
        if (n.end > t) active.push(n);
      }
      if (!active.length) {
        prevNote = null;
        continue;
      }
      if (active.length === 1) {
        prevNote = active[0];
        chosenId[f] = prevNote.id;
        chosenMidi[f] = prevNote.midi;
        continue;
      }
      let minActiveMidi = active[0].midi;
      for (let i = 1; i < active.length; i++) if (active[i].midi < minActiveMidi) minActiveMidi = active[i].midi;

      let best = active[0];
      let bestScore = -Infinity;
      for (let i = 0; i < active.length; i++) {
        const n = active[i];
        let score = (n.amp / Math.max(1e-6, maxAmp)) * 1.0;
        // Prefer higher lead voice (skyline)
        score += ((n.midi - minActiveMidi) / 12) * skylineBias;
        // Freshly struck note overtakes decaying tail of previous note
        if (t - n.start < 0.10) score += 0.16;
        // Continuity bonus to stay locked on the melody line
        if (prevNote) {
          if (prevNote.id === n.id) score += 0.14;
          else if (Math.abs(n.midi - prevNote.midi) <= 5) score += 0.18;
          else if (Math.abs(n.midi - prevNote.midi) >= 12) score -= 0.12;
        }
        if (score > bestScore) { bestScore = score; best = n; }
      }
      prevNote = best;
      chosenId[f] = best.id;
      chosenMidi[f] = best.midi;
    }

    // 3) Reconstruct monophonic segments preserving note identity (keeps repeated same-pitch notes split)
    const mono = [];
    let curId = -1;
    let curMidi = null;
    let curStart = 0;
    function flush(endFrame) {
      if (curId < 0 || curMidi === null) return;
      const dur = (endFrame - curStart) * step;
      if (dur >= minDurSec) {
        mono.push({ midi: curMidi, startSec: curStart * step, durationSec: dur });
      }
      curId = -1;
      curMidi = null;
    }
    for (let f = 0; f < numFrames; f++) {
      if (chosenId[f] !== curId) {
        flush(f);
        if (chosenId[f] >= 0) {
          curId = chosenId[f];
          curMidi = chosenMidi[f];
          curStart = f;
        }
      }
    }
    flush(numFrames);

    const contour = chosenMidi.map((m, i) => ({ t: i * step, midi: m }));
    return { notes: mono, contour };
  }

  /* ---------------- Quantizer & Measure Splitter ---------------- */
  function decomposeBeats(totalBeats) {
    const out = [];
    let rem = Math.round(totalBeats * 4) / 4;
    let guard = 0;
    while (rem >= 0.249 && guard++ < 16) {
      let picked = 0.25;
      for (let i = 0; i < VALID_DURS.length; i++) {
        if (VALID_DURS[i] <= rem + 0.001) { picked = VALID_DURS[i]; break; }
      }
      out.push(picked);
      rem = Math.round((rem - picked) * 4) / 4;
    }
    return out;
  }

  function quantizeNotes(rawNotes, opts) {
    opts = opts || {};
    if (!rawNotes || !rawNotes.length) return [];
    const bpm = Math.max(40, Math.min(220, Number(opts.bpm) || 100));
    const grid = Number(opts.grid) || 8; // 4, 8, or 16
    const stepBeats = 4 / grid;          // 1, 0.5, or 0.25
    const beatSec = 60 / bpm;
    const t0 = rawNotes[0].startSec;

    // 1) Legato gap closing: absorb brief bow-change / breath articulation gaps (< 42% beat or < 200ms)
    //    so consecutive melodic notes don't spawn ugly stray rests between every note.
    const maxArticulationGap = Math.min(0.20, beatSec * 0.42);
    const legatoNotes = rawNotes.map((n, i) => {
      let dur = n.durationSec;
      if (i + 1 < rawNotes.length) {
        const gap = rawNotes[i + 1].startSec - (n.startSec + n.durationSec);
        if (gap > 0 && gap <= maxArticulationGap) dur = rawNotes[i + 1].startSec - n.startSec;
      }
      return { midi: n.midi, startSec: n.startSec, durationSec: dur };
    });

    // 2) Phase-offset optimization: find sub-grid shift minimizing total onset snapping error
    let bestPhase = 0;
    let bestErr = Infinity;
    for (let p = 0; p < 16; p++) {
      const phase = (p / 16) * stepBeats;
      let err = 0;
      for (let i = 0; i < legatoNotes.length; i++) {
        const b = (legatoNotes[i].startSec - t0) / beatSec + phase;
        const snappedB = Math.round(b / stepBeats) * stepBeats;
        const d = b - snappedB;
        err += d * d;
      }
      if (err < bestErr) { bestErr = err; bestPhase = phase; }
    }

    // 3) Snap starts and durations to grid
    const snapped = legatoNotes.map(n => {
      const startBeat = Math.max(0, Math.round((((n.startSec - t0) / beatSec) + bestPhase) / stepBeats) * stepBeats);
      const rawBeats = Math.max(stepBeats, Math.round((n.durationSec / beatSec) / stepBeats) * stepBeats);
      return { midi: n.midi, startBeat, beats: rawBeats };
    });

    // 4) Resolve overlaps & only insert meaningful rests (>= max(0.5, stepBeats))
    const minRestBeats = Math.max(0.5, stepBeats);
    const timeline = [];
    let cursor = 0;
    for (let i = 0; i < snapped.length; i++) {
      const cur = snapped[i];
      let start = Math.max(cursor, cur.startBeat);
      const gap = Math.round((start - cursor) * 4) / 4;
      if (gap >= minRestBeats) {
        decomposeBeats(gap).forEach(b => timeline.push({ midi: null, beats: b }));
        cursor = start;
      } else if (gap > 0.001 && timeline.length) {
        // Tiny sub-half-beat leftover gap -> extend previous note cleanly instead of inserting 16th rest
        timeline[timeline.length - 1].beats = Math.round((timeline[timeline.length - 1].beats + gap) * 4) / 4;
        cursor = start;
      }
      let dur = cur.beats;
      if (i + 1 < snapped.length && snapped[i + 1].startBeat > start && start + dur > snapped[i + 1].startBeat) {
        dur = Math.max(stepBeats, snapped[i + 1].startBeat - start);
      }
      dur = Math.max(stepBeats, Math.min(8, Math.round(dur * 4) / 4));
      timeline.push({ midi: cur.midi, beats: dur });
      cursor = start + dur;
    }
    return timeline;
  }

  function decomposeTicks(totalTicks) {
    const out = [];
    let rem = Math.max(0, Math.round(totalTicks));
    let guard = 0;
    while (rem >= 12 && guard++ < 24) {
      let picked = NON_TUPLET_CATALOG[NON_TUPLET_CATALOG.length - 1];
      for (let i = 0; i < NON_TUPLET_CATALOG.length; i++) {
        if (NON_TUPLET_CATALOG[i].ticks <= rem) { picked = NON_TUPLET_CATALOG[i]; break; }
      }
      out.push({ base: picked.base, dots: picked.dots, tuplet: 0, ticks: picked.ticks, beats: picked.ticks / TICKS_PER_BEAT });
      rem -= picked.ticks;
    }
    return out;
  }

  function buildMeasures(events, timeSigId, transposeSemitones) {
    const ts = TIME_SIGS[timeSigId] || TIME_SIGS['4/4'];
    const barTicks = Math.round(ts.beats * TICKS_PER_BEAT);
    const shift = Number(transposeSemitones) || 0;
    const measures = [];
    let curBar = [];
    let posTicks = 0;

    function pushBar() {
      if (posTicks < barTicks - 1 && curBar.length) {
        decomposeTicks(barTicks - posTicks).forEach(part => curBar.push({
          midi: null, base: part.base, dots: part.dots, tuplet: 0, beats: part.beats, ticks: part.ticks,
          sourceIdx: -1, tiePrev: false, tieNext: false, dyn: '', hairpin: '', artic: '', slur: false, bow: '', finger: ''
        }));
      }
      if (curBar.length) measures.push(curBar);
      curBar = [];
      posTicks = 0;
    }

    events.forEach((rawEv, idx) => {
      const ev = normalizeEvent(rawEv);
      const midi = ev.midi === null ? null : Math.max(24, Math.min(108, ev.midi + shift));
      let remTicks = rhythmToTicks(ev.base, ev.dots, ev.tuplet);
      let isFirstChunk = true;

      // Fast path: if the event fits whole inside the remaining measure, preserve exact (base, dots, tuplet)
      const spaceInit = barTicks - posTicks;
      if (spaceInit < 12) pushBar();
      const spaceNow = barTicks - posTicks;
      if (remTicks <= spaceNow + 1 && spaceNow >= 12) {
        curBar.push({
          midi,
          base: ev.base,
          dots: ev.dots,
          tuplet: ev.tuplet,
          beats: ev.beats,
          ticks: remTicks,
          sourceIdx: idx,
          tiePrev: false,
          tieNext: midi !== null && !!ev.tie,
          dyn: ev.dyn,
          hairpin: ev.hairpin,
          artic: ev.artic,
          slur: ev.slur,
          bow: ev.bow,
          finger: ev.finger
        });
        posTicks += remTicks;
        if (posTicks >= barTicks - 1) pushBar();
        return;
      }

      // Cross-barline split: decompose cleanly into standard tied chunks
      while (remTicks >= 12) {
        const space = barTicks - posTicks;
        if (space < 12) { pushBar(); continue; }
        const take = Math.min(remTicks, space);
        const parts = decomposeTicks(take);
        if (!parts.length) { pushBar(); break; }
        const consumed = parts.reduce((s, p) => s + p.ticks, 0);
        parts.forEach((part, pIdx) => {
          const isLastOfEvent = (consumed >= remTicks - 11) && (pIdx === parts.length - 1);
          curBar.push({
            midi,
            base: part.base,
            dots: part.dots,
            tuplet: 0,
            beats: part.beats,
            ticks: part.ticks,
            sourceIdx: idx,
            tiePrev: midi !== null && !isFirstChunk,
            tieNext: midi !== null && (!isLastOfEvent || !!ev.tie),
            dyn: isFirstChunk ? ev.dyn : '',
            hairpin: ev.hairpin,
            artic: isFirstChunk ? ev.artic : '',
            slur: ev.slur,
            bow: isFirstChunk ? ev.bow : '',
            finger: isFirstChunk ? ev.finger : ''
          });
          isFirstChunk = false;
          posTicks += part.ticks;
        });
        remTicks -= consumed;
        if (posTicks >= barTicks - 11) pushBar();
      }
    });
    if (curBar.length) pushBar();
    return measures;
  }

  /* ---------------- Expression Resolver (Dynamics + Hairpins + Articulations) ---------------- */
  function resolvePlaybackEvents(events, transposeSemitones) {
    const shift = Number(transposeSemitones) || 0;
    const norm = events.map(normalizeEvent);
    const gains = [];
    const vels = [];
    let curGain = DYNAMIC_GAIN.mf;
    let curVel = DYNAMIC_VEL.mf;

    // 1) Base dynamics per event
    for (let i = 0; i < norm.length; i++) {
      const ev = norm[i];
      if (ev.dyn && DYNAMIC_GAIN[ev.dyn]) {
        if (ev.dyn === 'sfz') {
          gains.push(DYNAMIC_GAIN.sfz);
          vels.push(DYNAMIC_VEL.sfz);
          continue;
        }
        curGain = DYNAMIC_GAIN[ev.dyn];
        curVel = DYNAMIC_VEL[ev.dyn];
      }
      gains.push(curGain);
      vels.push(curVel);
    }

    // 2) Smooth hairpin ramps across consecutive 'cresc' or 'dim' notes
    let i = 0;
    while (i < norm.length) {
      const hp = norm[i].hairpin;
      if (hp === 'cresc' || hp === 'dim') {
        let j = i;
        while (j + 1 < norm.length && norm[j + 1].hairpin === hp) j++;
        const len = Math.max(1, j - i + 1);
        for (let k = i; k <= j; k++) {
          const frac = len === 1 ? 0.7 : (k - i) / (len - 1);
          const mul = hp === 'cresc' ? (0.88 + frac * 0.45) : (1.15 - frac * 0.45);
          gains[k] = Math.max(0.035, Math.min(0.34, gains[k] * mul));
          vels[k] = Math.max(20, Math.min(127, Math.round(vels[k] * mul)));
        }
        i = j + 1;
      } else {
        i++;
      }
    }

    // 3) Merge tied same-pitch consecutive notes & apply articulation gate/accent/fermata
    const out = [];
    let idx = 0;
    while (idx < norm.length) {
      const ev = norm[idx];
      let totalBeats = ev.beats;
      let endIdx = idx;
      let hasFermata = ev.artic === 'fermata';
      while (ev.midi !== null && norm[endIdx].tie && endIdx + 1 < norm.length && norm[endIdx + 1].midi === ev.midi) {
        endIdx++;
        totalBeats += norm[endIdx].beats;
        if (norm[endIdx].artic === 'fermata') hasFermata = true;
      }
      let gain = gains[idx];
      let vel = vels[idx];
      let gate = ev.slur ? 0.99 : 0.93;
      let bright = 1.0;
      if (ev.artic === 'staccato') gate = 0.46;
      else if (ev.artic === 'tenuto') gate = 0.99;
      else if (ev.artic === 'accent') { gain = Math.min(0.34, gain * 1.24); vel = Math.min(127, Math.round(vel * 1.18)); bright = 1.25; }
      else if (ev.artic === 'marcato') { gain = Math.min(0.35, gain * 1.32); vel = Math.min(127, Math.round(vel * 1.24)); gate = 0.78; bright = 1.35; }
      const timeScale = hasFermata ? 1.65 : 1.0;

      out.push({
        sourceIdx: idx,
        endSourceIdx: endIdx,
        midi: ev.midi === null ? null : Math.max(24, Math.min(108, ev.midi + shift)),
        beats: totalBeats * timeScale,
        rawBeats: totalBeats,
        gain,
        vel,
        gate,
        bright,
        artic: ev.artic
      });
      idx = endIdx + 1;
    }
    return out;
  }

  /* ---------------- Pure-JS SVG Treble-Clef Renderer (All Durations + Expressions) ---------------- */
  const TREBLE_CLEF_PATH =
    'M 12.2 44.5 C 7.5 44.5 5 41 5.5 37.2 C 6 33.8 9.2 31.8 12.2 32.5 C 14.8 33.1 16.4 35.6 15.8 38.2 ' +
    'C 15.2 40.4 13 41.6 11 41.1 C 12.2 43.2 15.8 43.6 18 41.2 C 19.6 39.4 19.8 36.2 19.2 32.8 ' +
    'L 14.2 5.5 C 13.6 1.8 14.4 -3.2 17.6 -6.2 C 19.8 -8.2 22.8 -6.6 22.6 -3.2 ' +
    'C 22.4 1.6 18.8 7.5 14.6 12.4 C 10.6 17.1 5.8 21.8 5.2 27.6 C 4.5 34.4 9.6 39.6 16.4 39.2 ' +
    'C 22.6 38.8 26.8 33.8 26.4 27.8 C 26 22.4 21.4 18.6 16.2 19.2 C 11.4 19.7 8.4 23.8 9.4 28.4 ' +
    'C 10.1 31.6 12.6 33.4 15.1 33.6 C 12.6 32.1 11.6 29.4 12.4 26.8 C 13.2 24.1 16.2 22.8 19 23.8 ' +
    'C 22.1 24.9 23.6 28.2 22.8 31.5 C 21.8 35.4 18.2 37.4 14.5 37.1 C 9.4 36.7 6.8 31.8 7.8 26.6 ' +
    'C 8.9 21 13.9 16.5 18.2 11.6 C 21.8 7.4 24.4 2.4 24.2 -2.6 C 24 -7.4 19.8 -10.5 16.2 -7.4 ' +
    'C 12.4 -4.1 11.8 1.5 12.7 6.4 L 17.6 33.2 C 18.2 36.4 17.8 40 15.6 42.6 C 14.5 43.9 13.4 44.5 12.2 44.5 Z';

  function escXml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function beamCountForBase(base) {
    if (base >= 64) return 4;
    if (base >= 32) return 3;
    if (base >= 16) return 2;
    if (base >= 8) return 1;
    return 0;
  }

  function renderScoreSVG(measures, opts) {
    opts = opts || {};
    const keyObj = KEY_MAP[opts.keyId] || KEY_MAP.C;
    const ts = TIME_SIGS[opts.timeSig] || TIME_SIGS['4/4'];
    const labelMode = opts.labelMode || 'none'; // 'none' | 'note' | 'jianpu'
    const selectedSourceIdx = opts.selectedSourceIdx !== undefined ? opts.selectedSourceIdx : -1;
    const activeSourceIdx = opts.activeSourceIdx !== undefined ? opts.activeSourceIdx : -1;
    const barsPerLine = opts.barsPerLine || 4;
    const width = opts.width || 920;
    const marginX = 28;
    const lineGap = 10;
    const staffH = lineGap * 4; // 40px
    const systemH = 172;
    const topPad = 56;
    const keyAlter = keyAlterations(keyObj);

    const systems = [];
    for (let i = 0; i < measures.length; i += barsPerLine) systems.push(measures.slice(i, i + barsPerLine));
    const totalH = Math.max(200, topPad + systems.length * systemH + 26);
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${totalH}" class="score-svg" role="img" aria-label="高音五线谱">`);

    if (opts.exportTitle) {
      out.push(`<text x="${width / 2}" y="26" text-anchor="middle" class="svg-title">${escXml(opts.exportTitle)}</text>`);
    }

    const yForStep = (staffTop, step) => staffTop + (38 - step) * (lineGap / 2);

    systems.forEach((sysBars, sysIdx) => {
      const staffTop = topPad + sysIdx * systemH;
      const xStart = marginX;
      const xEnd = width - marginX;

      for (let l = 0; l < 5; l++) {
        const y = staffTop + l * lineGap;
        out.push(`<line x1="${xStart}" y1="${y}" x2="${xEnd}" y2="${y}" class="staff-line" />`);
      }
      out.push(`<line x1="${xStart}" y1="${staffTop}" x2="${xStart}" y2="${staffTop + staffH}" class="bar-line" />`);

      const firstBarNum = sysIdx * barsPerLine + 1;
      out.push(`<text x="${xStart}" y="${staffTop - 16}" class="bar-num">${firstBarNum}</text>`);
      out.push(`<g transform="translate(${xStart + 4}, ${staffTop + 1}) scale(1.06)"><path d="${TREBLE_CLEF_PATH}" class="clef-path" /></g>`);

      let cursorX = xStart + 42;
      const sigCount = Math.abs(keyObj.fifths);
      const isSharpKey = keyObj.fifths > 0;
      for (let k = 0; k < sigCount; k++) {
        const step = isSharpKey ? SHARP_TREBLE_STEPS[k] : FLAT_TREBLE_STEPS[k];
        const ky = yForStep(staffTop, step) + 4;
        out.push(`<text x="${cursorX}" y="${ky}" class="key-acc">${isSharpKey ? '♯' : '♭'}</text>`);
        cursorX += 11;
      }
      if (sigCount > 0) cursorX += 6;

      if (sysIdx === 0) {
        const topNum = ts.top || ts.beats;
        const botNum = ts.bottom || ts.unit;
        out.push(`<text x="${cursorX + 4}" y="${staffTop + 17}" class="time-sig">${topNum}</text>`);
        out.push(`<text x="${cursorX + 4}" y="${staffTop + 37}" class="time-sig">${botNum}</text>`);
        cursorX += 26;
      } else {
        cursorX += 8;
      }

      const contentW = xEnd - cursorX;
      const barW = contentW / sysBars.length;
      const sysSlots = []; // for cross-bar slurs / hairpins on the same system

      sysBars.forEach((bar, bIdx) => {
        const bx = cursorX + bIdx * barW;
        const bxEnd = bx + barW;
        const isLastOverall = (sysIdx * barsPerLine + bIdx) === measures.length - 1;
        const activeAcc = new Map();

        const weights = bar.map(ev => Math.pow(Math.max(0.08, ev.beats), 0.42));
        const sumW = weights.reduce((a, b) => a + b, 0) || 1;
        const padLeft = 16;
        const padRight = 12;
        const usable = Math.max(30, barW - padLeft - padRight);
        let accW = 0;

        const slots = [];
        let tickCursor = 0;
        bar.forEach((rawEv, eIdx) => {
          const ev = Object.assign({ base: inferRhythmFromBeats(rawEv.beats).base, dots: 0, tuplet: 0 }, rawEv);
          const nx = bx + padLeft + (accW / sumW) * usable;
          accW += weights[eIdx];
          const sp = ev.midi === null ? null : midiToSpell(ev.midi, keyObj.flats);
          const ny = sp ? yForStep(staffTop, sp.step) : staffTop + 20;
          const bCount = beamCountForBase(ev.base);
          const sl = {
            ev, eIdx, nx, ny, sp, bCount,
            tickStart: tickCursor,
            beatGroup: Math.floor((tickCursor + 1) / TICKS_PER_BEAT)
          };
          slots.push(sl);
          sysSlots.push(sl);
          tickCursor += ev.ticks || rhythmToTicks(ev.base, ev.dots, ev.tuplet);
        });

        // Build beam groups (2+ consecutive beamable notes with base >= 8 in same beat)
        const beamOfSlot = new Map();
        const beamGroups = [];
        let run = [];
        function flushBeamRun() {
          if (run.length >= 2) {
            const avgStep = run.reduce((s, sl) => s + sl.sp.step, 0) / run.length;
            const stemUp = avgStep < 34;
            const maxBeams = Math.max(...run.map(sl => sl.bCount));
            const baseLen = maxBeams >= 4 ? 38 : (maxBeams >= 3 ? 34 : 30);
            const minClear = maxBeams >= 4 ? 30 : (maxBeams >= 3 ? 26 : 22);
            const first = run[0];
            const last = run[run.length - 1];
            let y1 = stemUp ? first.ny - baseLen : first.ny + baseLen;
            let y2 = stemUp ? last.ny - baseLen : last.ny + baseLen;
            const maxSlope = 9;
            if (Math.abs(y2 - y1) > maxSlope) {
              const mid = (y1 + y2) / 2;
              const halfS = (y2 > y1 ? 1 : -1) * (maxSlope / 2);
              y1 = mid - halfS;
              y2 = mid + halfS;
            }
            const spanX = Math.max(1, last.nx - first.nx);
            let adjust = 0;
            run.forEach(sl => {
              const t = (sl.nx - first.nx) / spanX;
              const by = y1 + t * (y2 - y1);
              if (stemUp) {
                const need = (sl.ny - minClear) - by;
                if (need < adjust) adjust = need;
              } else {
                const need = (sl.ny + minClear) - by;
                if (need > adjust) adjust = need;
              }
            });
            y1 += adjust;
            y2 += adjust;
            const grp = { slots: run.slice(), stemUp, y1, y2, maxBeams, firstX: first.nx + (stemUp ? 5.2 : -5.2), lastX: last.nx + (stemUp ? 5.2 : -5.2) };
            beamGroups.push(grp);
            run.forEach(sl => beamOfSlot.set(sl.eIdx, grp));
          }
          run = [];
        }
        slots.forEach(sl => {
          const beamable = sl.ev.midi !== null && sl.bCount >= 1;
          if (!beamable) { flushBeamRun(); return; }
          if (run.length && (run[0].beatGroup !== sl.beatGroup || run[0].ev.tuplet !== sl.ev.tuplet)) flushBeamRun();
          run.push(sl);
        });
        flushBeamRun();

        // Render each note / rest slot
        slots.forEach((sl, sIdx) => {
          const { ev, eIdx, nx, ny, sp, bCount } = sl;
          const isSelected = ev.sourceIdx >= 0 && ev.sourceIdx === selectedSourceIdx;
          const isActive = ev.sourceIdx >= 0 && ev.sourceIdx === activeSourceIdx;
          const cls = ['score-ev'];
          if (isSelected) cls.push('is-selected');
          if (isActive) cls.push('is-active');

          if (ev.midi === null) {
            // Render all 7 rest glyphs (1, 2, 4, 8, 16, 32, 64) + single/double dots
            const ry = staffTop + 20;
            out.push(`<g class="${cls.join(' ')} score-rest" data-source-idx="${ev.sourceIdx}" data-base="${ev.base}" tabindex="0" role="button" aria-label="休止符 ${formatRhythmLabel(ev)}">`);
            if (ev.base === 1) {
              out.push(`<rect x="${nx - 5.5}" y="${staffTop + 10}" width="11" height="4.8" class="rest-fill" />`);
            } else if (ev.base === 2) {
              out.push(`<rect x="${nx - 5.5}" y="${staffTop + 15.2}" width="11" height="4.8" class="rest-fill" />`);
            } else if (ev.base === 4) {
              out.push(`<path d="M ${nx - 2} ${ry - 11} L ${nx + 3} ${ry - 4} L ${nx - 2} ${ry + 2} C ${nx + 3} ${ry + 5} ${nx + 3} ${ry + 9} ${nx - 1} ${ry + 11}" class="rest-stroke" fill="none" />`);
            } else {
              // 8th (1 hook), 16th (2 hooks), 32nd (3 hooks), 64th (4 hooks)
              const hooks = beamCountForBase(ev.base);
              const topY = ry - 6 - (hooks - 1) * 2.5;
              const botY = ry + 10 + (hooks > 2 ? 3 : 0);
              out.push(`<line x1="${nx + 3.2}" y1="${topY}" x2="${nx - 3.2}" y2="${botY}" class="rest-stroke" />`);
              for (let h = 0; h < hooks; h++) {
                const hy = topY + 2 + h * 5.2;
                const hx = nx + 2.2 - h * 1.4;
                out.push(`<circle cx="${(hx - 3.4).toFixed(1)}" cy="${hy.toFixed(1)}" r="1.9" class="rest-fill" />`);
                out.push(`<path d="M ${(hx - 2.6).toFixed(1)} ${(hy + 0.5).toFixed(1)} Q ${hx.toFixed(1)} ${(hy + 1.5).toFixed(1)} ${(hx + 1.5).toFixed(1)} ${(hy - 1.5).toFixed(1)}" class="rest-stroke" fill="none" />`);
              }
            }
            if (ev.dots >= 1) out.push(`<circle cx="${nx + 9}" cy="${ry - 5}" r="1.7" class="note-dot" />`);
            if (ev.dots >= 2) out.push(`<circle cx="${nx + 13.5}" cy="${ry - 5}" r="1.7" class="note-dot" />`);
            out.push(`<rect x="${nx - 10}" y="${staffTop}" width="20" height="${staffH}" fill="transparent" />`);
            out.push('</g>');
            return;
          }

          const outOfRange = ev.midi < TREBLE_MIN_MIDI;
          if (outOfRange) cls.push('is-oor');

          const expected = activeAcc.has(sp.step) ? activeAcc.get(sp.step) : keyAlter[sp.letterIdx];
          let accChar = '';
          if (sp.acc !== expected) {
            accChar = sp.acc === 1 ? '♯' : sp.acc === -1 ? '♭' : '♮';
            activeAcc.set(sp.step, sp.acc);
          }

          out.push(`<g class="${cls.join(' ')} score-note" data-source-idx="${ev.sourceIdx}" data-midi="${ev.midi}" data-base="${ev.base}" tabindex="0" role="button" aria-label="${sp.name} ${formatRhythmLabel(ev)}">`);

          // Ledger lines
          if (sp.step <= 28) {
            for (let ls = 28; ls >= sp.step; ls -= 2) {
              const ly = yForStep(staffTop, ls);
              out.push(`<line x1="${nx - 10}" y1="${ly}" x2="${nx + 10}" y2="${ly}" class="ledger-line" />`);
            }
          } else if (sp.step >= 40) {
            for (let ls = 40; ls <= sp.step; ls += 2) {
              const ly = yForStep(staffTop, ls);
              out.push(`<line x1="${nx - 10}" y1="${ly}" x2="${nx + 10}" y2="${ly}" class="ledger-line" />`);
            }
          }

          if (accChar) out.push(`<text x="${nx - 15}" y="${ny + 4.5}" class="note-acc">${accChar}</text>`);

          // Notehead (whole / half hollow, quarter..64th solid)
          const hollow = ev.base <= 2;
          if (ev.base === 1) {
            out.push(`<ellipse cx="${nx}" cy="${ny}" rx="6.6" ry="4.3" class="note-head-hollow" />`);
          } else {
            out.push(`<ellipse cx="${nx}" cy="${ny}" rx="5.8" ry="4.1" transform="rotate(-22 ${nx} ${ny})" class="${hollow ? 'note-head-hollow' : 'note-head'}" />`);
          }

          // Single & double augmentation dots
          const dotY = (sp.step % 2 === 0) ? ny - 3.5 : ny;
          if (ev.dots >= 1) out.push(`<circle cx="${nx + 9.5}" cy="${dotY}" r="1.75" class="note-dot" />`);
          if (ev.dots >= 2) out.push(`<circle cx="${nx + 14.2}" cy="${dotY}" r="1.75" class="note-dot" />`);

          // Stem + 1..4 flags (when not whole note)
          const bGrp = beamOfSlot.get(eIdx);
          const stemUp = bGrp ? bGrp.stemUp : (sp.step < 34);
          sl.stemUp = stemUp;
          if (ev.base >= 2) {
            const sx = stemUp ? nx + 5.2 : nx - 5.2;
            const sy1 = ny;
            const flagStemLen = bCount >= 4 ? 38 : (bCount >= 3 ? 34 : 30);
            let sy2 = stemUp ? ny - flagStemLen : ny + flagStemLen;
            if (bGrp) {
              const spanX = Math.max(1, bGrp.lastX - bGrp.firstX);
              const t = (sx - bGrp.firstX) / spanX;
              sy2 = bGrp.y1 + t * (bGrp.y2 - bGrp.y1);
            }
            out.push(`<line x1="${sx}" y1="${sy1}" x2="${sx}" y2="${sy2}" class="note-stem" />`);

            if (!bGrp && bCount > 0) {
              const flagStep = bCount >= 4 ? 4.8 : 5.6;
              for (let fl = 0; fl < bCount; fl++) {
                const fy = stemUp ? sy2 + fl * flagStep : sy2 - fl * flagStep;
                if (stemUp) {
                  out.push(`<path d="M ${sx} ${fy} C ${sx + 7} ${fy + 3.5} ${sx + 9} ${fy + 9.5} ${sx + 5} ${fy + 14}" class="note-flag" fill="none" />`);
                } else {
                  out.push(`<path d="M ${sx} ${fy} C ${sx + 7} ${fy - 3.5} ${sx + 9} ${fy - 9.5} ${sx + 5} ${fy - 14}" class="note-flag" fill="none" />`);
                }
              }
            }
          }

          // Articulation mark (placed cleanly on notehead side opposite stem, or above staff for fermata)
          if (ev.artic) {
            const oppDir = stemUp ? 1 : -1;
            const ay = ny + oppDir * 12;
            if (ev.artic === 'staccato') {
              out.push(`<circle cx="${nx}" cy="${ay}" r="2.1" class="score-artic-fill" />`);
            } else if (ev.artic === 'accent') {
              out.push(`<path d="M ${nx - 5.5} ${ay - 3} L ${nx + 5.5} ${ay} L ${nx - 5.5} ${ay + 3}" class="score-artic-stroke" fill="none" />`);
            } else if (ev.artic === 'tenuto') {
              out.push(`<line x1="${nx - 5.5}" y1="${ay}" x2="${nx + 5.5}" y2="${ay}" class="score-artic-stroke" />`);
            } else if (ev.artic === 'marcato') {
              out.push(`<path d="M ${nx - 4.5} ${ay + 3} L ${nx} ${ay - 4.5} L ${nx + 4.5} ${ay + 3}" class="score-artic-stroke" fill="none" />`);
            } else if (ev.artic === 'fermata') {
              const fy = Math.min(staffTop - 10, ny - 16);
              out.push(`<path d="M ${nx - 8.5} ${fy + 3} A 8.5 7 0 0 1 ${nx + 8.5} ${fy + 3}" class="score-artic-stroke" fill="none" />`);
              out.push(`<circle cx="${nx}" cy="${fy + 1.5}" r="1.7" class="score-artic-fill" />`);
            }
          }

          // Bowing (down-bow ⊓ / up-bow ∨) & Fingering (0-4) above staff
          let topMarkY = Math.min(staffTop - 12, ny - (stemUp ? 36 : 16));
          if (ev.artic === 'fermata') topMarkY -= 12;
          if (ev.bow === 'down') {
            out.push(`<path d="M ${nx - 4.5} ${topMarkY + 3} V ${topMarkY - 4} H ${nx + 4.5} V ${topMarkY + 3}" class="score-bow" fill="none" />`);
            out.push(`<line x1="${nx - 4.5}" y1="${topMarkY - 3}" x2="${nx + 4.5}" y2="${topMarkY - 3}" class="score-bow-thick" />`);
            topMarkY -= 12;
          } else if (ev.bow === 'up') {
            out.push(`<path d="M ${nx - 4} ${topMarkY - 5} L ${nx} ${topMarkY + 4} L ${nx + 4} ${topMarkY - 5}" class="score-bow" fill="none" />`);
            topMarkY -= 12;
          }
          if (ev.finger) {
            out.push(`<text x="${nx}" y="${topMarkY}" text-anchor="middle" class="score-finger">${ev.finger}</text>`);
          }

          // Dynamic marking (ppp..fff / sfz) below staff
          if (ev.dyn) {
            const dy = Math.max(staffTop + staffH + 20, ny + 22);
            out.push(`<text x="${nx}" y="${dy}" text-anchor="middle" class="score-dyn">${escXml(ev.dyn)}</text>`);
          }

          // Tie arc to next note
          if (ev.tieNext) {
            const nextSl = slots[sIdx + 1];
            const tieSpan = nextSl ? Math.max(12, nextSl.nx - nx - 10) : Math.min(34, (weights[eIdx] / sumW) * usable * 0.85);
            const curveDir = sp.step < 34 ? 1 : -1;
            const ty = ny + curveDir * 7;
            out.push(`<path d="M ${nx + 5} ${ty} Q ${nx + 5 + tieSpan / 2} ${ty + curveDir * 8} ${nx + 5 + tieSpan} ${ty}" class="note-tie" fill="none" />`);
          }

          // Optional helper label below staff (Note name or Jianpu)
          if (labelMode !== 'none') {
            const lbl = labelMode === 'jianpu' ? jianpuLabel(ev.midi, keyObj) : sp.name;
            const ly = staffTop + staffH + (ev.dyn || ev.hairpin ? 36 : 22);
            out.push(`<text x="${nx}" y="${ly}" text-anchor="middle" class="note-label">${lbl}</text>`);
          }

          // Invisible wider click/drag target
          out.push(`<rect x="${nx - 10}" y="${ny - 18}" width="20" height="36" fill="transparent" />`);
          out.push('</g>');
        });

        // Draw multi-level beams (1st = 8th, 2nd = 16th, 3rd = 32nd, 4th = 64th!)
        beamGroups.forEach(grp => {
          const dir = grp.stemUp ? 4.8 : -4.8;
          const spanX = Math.max(1, grp.lastX - grp.firstX);
          // Level 1 primary beam spans entire group
          out.push(`<line x1="${grp.firstX}" y1="${grp.y1}" x2="${grp.lastX}" y2="${grp.y2}" class="score-beam" />`);
          for (let lvl = 2; lvl <= grp.maxBeams; lvl++) {
            const offset = dir * (lvl - 1);
            for (let i = 0; i < grp.slots.length; i++) {
              const cur = grp.slots[i];
              if (cur.bCount < lvl) continue;
              const next = grp.slots[i + 1];
              const sx1 = cur.nx + (grp.stemUp ? 5.2 : -5.2);
              const t1 = (sx1 - grp.firstX) / spanX;
              const by1 = grp.y1 + t1 * (grp.y2 - grp.y1) + offset;
              if (next && next.bCount >= lvl) {
                const sx2 = next.nx + (grp.stemUp ? 5.2 : -5.2);
                const t2 = (sx2 - grp.firstX) / spanX;
                const by2 = grp.y1 + t2 * (grp.y2 - grp.y1) + offset;
                out.push(`<line x1="${sx1}" y1="${by1}" x2="${sx2}" y2="${by2}" class="score-beam score-beam-sub" />`);
              } else if (i === 0 || grp.slots[i - 1].bCount < lvl) {
                const stub = (i === grp.slots.length - 1 ? -8 : 8);
                out.push(`<line x1="${sx1}" y1="${by1}" x2="${sx1 + stub}" y2="${by1}" class="score-beam score-beam-sub" />`);
              }
            }
          }
        });

        // Draw triplet brackets + italic '3' over consecutive tuplet===3 runs (grouped by up to 3)
        let ti = 0;
        while (ti < slots.length) {
          if (slots[ti].ev.tuplet !== 3) { ti++; continue; }
          let tj = ti;
          while (tj + 1 < slots.length && slots[tj + 1].ev.tuplet === 3 && (tj - ti + 1) < 3) tj++;
          const first = slots[ti], last = slots[tj];
          const midX = (first.nx + last.nx) / 2;
          const minY = Math.min(staffTop - 14, ...slots.slice(ti, tj + 1).map(s => s.ny - 34));
          const x1 = first.nx - 6, x2 = last.nx + 6;
          if (tj > ti) {
            out.push(`<path d="M ${x1} ${minY + 5} V ${minY} H ${midX - 7} M ${midX + 7} ${minY} H ${x2} V ${minY + 5}" class="score-tuplet-bracket" fill="none" />`);
          }
          out.push(`<text x="${midX}" y="${minY + 3.5}" text-anchor="middle" class="score-tuplet-num">3</text>`);
          ti = tj + 1;
        }

        // Barline
        if (isLastOverall) {
          out.push(`<line x1="${bxEnd - 4}" y1="${staffTop}" x2="${bxEnd - 4}" y2="${staffTop + staffH}" class="bar-line" />`);
          out.push(`<line x1="${bxEnd}" y1="${staffTop}" x2="${bxEnd}" y2="${staffTop + staffH}" class="bar-line-final" />`);
        } else {
          out.push(`<line x1="${bxEnd}" y1="${staffTop}" x2="${bxEnd}" y2="${staffTop + staffH}" class="bar-line" />`);
        }
      });

      // System-level Hairpins (cresc < / dim >) below staff
      let hi = 0;
      while (hi < sysSlots.length) {
        const hp = sysSlots[hi].ev.hairpin;
        if (hp !== 'cresc' && hp !== 'dim') { hi++; continue; }
        let hj = hi;
        while (hj + 1 < sysSlots.length && sysSlots[hj + 1].ev.hairpin === hp) hj++;
        const x1 = sysSlots[hi].nx - 6;
        const x2 = Math.max(x1 + 22, sysSlots[hj].nx + 10);
        const hy = staffTop + staffH + 22;
        if (hp === 'cresc') {
          out.push(`<path d="M ${x2} ${hy - 4.5} L ${x1} ${hy} L ${x2} ${hy + 4.5}" class="score-hairpin" fill="none" />`);
        } else {
          out.push(`<path d="M ${x1} ${hy - 4.5} L ${x2} ${hy} L ${x1} ${hy + 4.5}" class="score-hairpin" fill="none" />`);
        }
        hi = hj + 1;
      }

      // System-level Slur phrase arcs across consecutive slurred pitched notes
      let si = 0;
      while (si < sysSlots.length) {
        if (!sysSlots[si].ev.slur || sysSlots[si].ev.midi === null) { si++; continue; }
        let sj = si;
        while (sj + 1 < sysSlots.length && sysSlots[sj + 1].ev.slur && sysSlots[sj + 1].ev.midi !== null) sj++;
        if (sj > si) {
          const sFirst = sysSlots[si], sLast = sysSlots[sj];
          const avgStemUp = sysSlots.slice(si, sj + 1).filter(s => s.stemUp).length >= (sj - si + 1) / 2;
          const dir = avgStemUp ? 1 : -1; // curve opposite stems
          const y1 = sFirst.ny + dir * 10;
          const y2 = sLast.ny + dir * 10;
          const ctrlY = (dir > 0 ? Math.max(y1, y2) : Math.min(y1, y2)) + dir * 12;
          const midX = (sFirst.nx + sLast.nx) / 2;
          out.push(`<path d="M ${sFirst.nx} ${y1} Q ${midX} ${ctrlY} ${sLast.nx} ${y2}" class="score-slur" fill="none" />`);
        }
        si = sj + 1;
      }
    });

    out.push('</svg>');
    return out.join('');
  }

  /* ---------------- Standard MIDI File (SMF Type 0) Exporter (Expression-Aware!) ---------------- */
  function encodeVarLen(val) {
    let v = Math.max(0, Math.floor(val));
    const bytes = [v & 0x7f];
    while ((v >>= 7) > 0) bytes.unshift((v & 0x7f) | 0x80);
    return bytes;
  }
  function exportMidiBytes(events, opts) {
    opts = opts || {};
    const bpm = Math.max(40, Math.min(220, Number(opts.bpm) || 100));
    const shift = Number(opts.transposeSemitones) || 0;
    const tpq = 480;
    const mpqn = Math.round(60000000 / bpm);
    const track = [];

    track.push(0x00, 0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff);
    track.push(0x00, 0xc0, 0);

    const resolved = resolvePlaybackEvents(events, shift);
    let pendingDelta = 0;
    resolved.forEach(ev => {
      const ticks = Math.max(1, Math.round(ev.beats * tpq));
      if (ev.midi === null) {
        pendingDelta += ticks;
        return;
      }
      const durTicks = Math.max(1, Math.round(ticks * ev.gate));
      const gapTicks = Math.max(0, ticks - durTicks);
      track.push(...encodeVarLen(pendingDelta), 0x90, ev.midi, ev.vel);
      track.push(...encodeVarLen(durTicks), 0x80, ev.midi, 0);
      pendingDelta = gapTicks;
    });
    track.push(...encodeVarLen(pendingDelta), 0xff, 0x2f, 0x00);

    const header = [
      0x4d, 0x54, 0x68, 0x64,
      0x00, 0x00, 0x00, 0x06,
      0x00, 0x00, 0x00, 0x01,
      (tpq >> 8) & 0xff, tpq & 0xff
    ];
    const len = track.length;
    const trkHeader = [
      0x4d, 0x54, 0x72, 0x6b,
      (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff
    ];
    return new Uint8Array([...header, ...trkHeader, ...track]);
  }

  /* ---------------- MusicXML 3.1 Exporter & Importer + MIDI Importer ---------------- */
  const XML_TYPE_MAP = { 1: 'whole', 2: 'half', 4: 'quarter', 8: 'eighth', 16: '16th', 32: '32nd', 64: '64th' };
  const XML_TYPE_TO_BASE = { whole: 1, half: 2, quarter: 4, eighth: 8, '16th': 16, '32nd': 32, '64th': 64 };

  function exportMusicXml(events, opts) {
    opts = opts || {};
    const keyObj = KEY_MAP[opts.keyId] || KEY_MAP.C;
    const ts = TIME_SIGS[opts.timeSig] || TIME_SIGS['4/4'];
    const bpm = Math.max(40, Math.min(220, Number(opts.bpm) || 100));
    const title = opts.title || 'Untitled Score';
    const measures = buildMeasures(events, opts.timeSig || '4/4', opts.transposeSemitones || 0);
    const divisions = TICKS_PER_BEAT; // 192 divisions per quarter note -> exact for 64th & triplets!

    const out = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
      '<score-partwise version="3.1">',
      `  <work><work-title>${escXml(title)}</work-title></work>`,
      '  <part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list>',
      '  <part id="P1">'
    ];

    measures.forEach((bar, mIdx) => {
      out.push(`    <measure number="${mIdx + 1}">`);
      if (mIdx === 0) {
        out.push('      <attributes>');
        out.push(`        <divisions>${divisions}</divisions>`);
        out.push(`        <key><fifths>${keyObj.fifths}</fifths></key>`);
        out.push(`        <time><beats>${ts.top || ts.beats}</beats><beat-type>${ts.bottom || ts.unit}</beat-type></time>`);
        out.push('        <clef><sign>G</sign><line>2</line></clef>');
        out.push('      </attributes>');
        out.push(`      <direction placement="above"><sound tempo="${bpm}"/></direction>`);
      }
      bar.forEach(ev => {
        if (ev.dyn) {
          out.push(`      <direction placement="below"><direction-type><dynamics><${ev.dyn}/></dynamics></direction-type></direction>`);
        }
        const durTicks = ev.ticks || rhythmToTicks(ev.base, ev.dots, ev.tuplet);
        out.push('      <note>');
        if (ev.midi === null) {
          out.push('        <rest/>');
        } else {
          const sp = midiToSpell(ev.midi, keyObj.flats);
          out.push(`        <pitch><step>${sp.letter}</step>${sp.acc ? `<alter>${sp.acc}</alter>` : ''}<octave>${sp.octave}</octave></pitch>`);
        }
        out.push(`        <duration>${durTicks}</duration>`);
        if (ev.tiePrev) out.push('        <tie type="stop"/>');
        if (ev.tieNext) out.push('        <tie type="start"/>');
        out.push(`        <type>${XML_TYPE_MAP[ev.base] || 'quarter'}</type>`);
        for (let d = 0; d < (ev.dots || 0); d++) out.push('        <dot/>');
        if (ev.tuplet === 3) {
          out.push('        <time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>');
        }
        const nots = [];
        if (ev.tiePrev) nots.push('<tied type="stop"/>');
        if (ev.tieNext) nots.push('<tied type="start"/>');
        if (ev.artic === 'fermata') nots.push('<fermata/>');
        else if (ev.artic) {
          const xmlArt = ev.artic === 'marcato' ? 'strong-accent' : ev.artic;
          nots.push(`<articulations><${xmlArt}/></articulations>`);
        }
        const tech = [];
        if (ev.bow === 'down') tech.push('<down-bow/>');
        else if (ev.bow === 'up') tech.push('<up-bow/>');
        if (ev.finger) tech.push(`<fingering>${ev.finger}</fingering>`);
        if (tech.length) nots.push(`<technical>${tech.join('')}</technical>`);
        if (nots.length) out.push(`        <notations>${nots.join('')}</notations>`);
        out.push('      </note>');
      });
      out.push('    </measure>');
    });

    out.push('  </part>', '</score-partwise>');
    return out.join('\n');
  }

  function parseMusicXml(xmlText) {
    if (typeof DOMParser === 'undefined') return null;
    const doc = new DOMParser().parseFromString(String(xmlText || ''), 'application/xml');
    if (!doc || doc.querySelector('parsererror')) return null;
    const titleEl = doc.querySelector('work-title') || doc.querySelector('movement-title');
    const title = titleEl ? titleEl.textContent.trim() : '';
    const fifthsEl = doc.querySelector('key > fifths');
    const fifths = fifthsEl ? parseInt(fifthsEl.textContent, 10) : 0;
    const keyObj = KEYS.find(k => k.fifths === fifths) || KEY_MAP.C;
    const beatsEl = doc.querySelector('time > beats');
    const beatTypeEl = doc.querySelector('time > beat-type');
    let timeSig = '4/4';
    if (beatsEl && beatTypeEl) {
      const cand = `${beatsEl.textContent.trim()}/${beatTypeEl.textContent.trim()}`;
      if (TIME_SIGS[cand]) timeSig = cand;
    }
    const soundEl = doc.querySelector('sound[tempo]');
    const bpm = soundEl ? Math.max(40, Math.min(220, Math.round(Number(soundEl.getAttribute('tempo')) || 100))) : 100;

    const part = doc.querySelector('part');
    if (!part) return null;
    let divisions = 1;
    let pendingDyn = '';
    const events = [];
    const pcMap = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

    part.querySelectorAll('measure').forEach(meas => {
      const divEl = meas.querySelector('attributes > divisions');
      if (divEl) divisions = Math.max(1, parseInt(divEl.textContent, 10) || 1);
      Array.from(meas.children).forEach(child => {
        const tag = child.tagName.toLowerCase();
        if (tag === 'direction') {
          const dynNode = child.querySelector('dynamics');
          if (dynNode && dynNode.firstElementChild) {
            const dName = dynNode.firstElementChild.tagName.toLowerCase();
            if (DYNAMICS.includes(dName)) pendingDyn = dName;
          }
          return;
        }
        if (tag !== 'note') return;
        if (child.querySelector('chord') || child.querySelector('grace')) return; // lead monophonic voice
        const voiceEl = child.querySelector('voice');
        if (voiceEl && voiceEl.textContent.trim() !== '1') return;

        let midi = null;
        if (!child.querySelector('rest')) {
          const stepEl = child.querySelector('pitch > step');
          const octEl = child.querySelector('pitch > octave');
          if (!stepEl || !octEl) return;
          const alterEl = child.querySelector('pitch > alter');
          const pc = pcMap[stepEl.textContent.trim().toUpperCase()] ?? 0;
          const alter = alterEl ? parseInt(alterEl.textContent, 10) || 0 : 0;
          const oct = parseInt(octEl.textContent, 10);
          midi = (oct + 1) * 12 + pc + alter;
        }
        const typeEl = child.querySelector('type');
        const typeStr = typeEl ? typeEl.textContent.trim().toLowerCase() : '';
        const dots = Math.min(2, child.querySelectorAll('dot').length);
        const tmActual = child.querySelector('time-modification > actual-notes');
        const tuplet = (tmActual && parseInt(tmActual.textContent, 10) === 3) ? 3 : 0;
        let base = XML_TYPE_TO_BASE[typeStr];
        if (!base) {
          const durEl = child.querySelector('duration');
          const rawBeats = durEl ? (Number(durEl.textContent) / divisions) : 1;
          const inf = inferRhythmFromBeats(rawBeats);
          base = inf.base;
        }

        let artic = '';
        if (child.querySelector('fermata')) artic = 'fermata';
        else if (child.querySelector('articulations > staccato')) artic = 'staccato';
        else if (child.querySelector('articulations > strong-accent')) artic = 'marcato';
        else if (child.querySelector('articulations > accent')) artic = 'accent';
        else if (child.querySelector('articulations > tenuto')) artic = 'tenuto';

        let bow = '';
        if (child.querySelector('technical > down-bow')) bow = 'down';
        else if (child.querySelector('technical > up-bow')) bow = 'up';
        const finEl = child.querySelector('technical > fingering');
        const finger = finEl ? finEl.textContent.trim() : '';
        const tieStart = !!child.querySelector('tie[type="start"]');

        events.push(normalizeEvent({ midi, base, dots, tuplet, dyn: pendingDyn, artic, tie: tieStart, bow, finger }));
        pendingDyn = '';
      });
    });

    return { title, bpm, timeSig, keyId: keyObj.id, events };
  }

  function parseMidiBytes(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (u8.length < 14 || String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'MThd') return null;
    const tpq = (u8[12] << 8) | u8[13];
    if (!tpq || (tpq & 0x8000)) return null;

    let pos = 14;
    let bpm = 100;
    const rawNotes = [];
    while (pos + 8 <= u8.length) {
      const id = String.fromCharCode(u8[pos], u8[pos + 1], u8[pos + 2], u8[pos + 3]);
      const trkLen = ((u8[pos + 4] << 24) >>> 0) | (u8[pos + 5] << 16) | (u8[pos + 6] << 8) | u8[pos + 7];
      pos += 8;
      const end = Math.min(u8.length, pos + trkLen);
      if (id !== 'MTrk') { pos = end; continue; }

      let tick = 0;
      let running = 0;
      const active = new Map();
      while (pos < end) {
        let delta = 0, b = 0;
        do { b = u8[pos++]; delta = (delta << 7) | (b & 0x7f); } while ((b & 0x80) && pos < end);
        tick += delta;
        if (pos >= end) break;
        let status = u8[pos];
        if (status & 0x80) { pos++; if (status < 0xf0) running = status; } else { status = running; }

        if (status === 0xff) {
          const metaType = u8[pos++];
          let mLen = 0;
          do { b = u8[pos++]; mLen = (mLen << 7) | (b & 0x7f); } while ((b & 0x80) && pos < end);
          if (metaType === 0x51 && mLen === 3 && pos + 3 <= end) {
            const mpqn = (u8[pos] << 16) | (u8[pos + 1] << 8) | u8[pos + 2];
            if (mpqn > 0) bpm = Math.max(40, Math.min(220, Math.round(60000000 / mpqn)));
          }
          pos += mLen;
        } else if (status === 0xf0 || status === 0xf7) {
          let sLen = 0;
          do { b = u8[pos++]; sLen = (sLen << 7) | (b & 0x7f); } while ((b & 0x80) && pos < end);
          pos += sLen;
        } else {
          const type = status & 0xf0;
          const d1 = u8[pos++];
          const d2 = (type === 0xc0 || type === 0xd0) ? 0 : u8[pos++];
          if (type === 0x90 && d2 > 0) {
            active.set(d1, { startTick: tick, vel: d2 });
          } else if (type === 0x80 || (type === 0x90 && d2 === 0)) {
            const st = active.get(d1);
            if (st) {
              active.delete(d1);
              const durBeats = Math.max(0.0625, (tick - st.startTick) / tpq);
              rawNotes.push({ midi: d1, startBeat: st.startTick / tpq, beats: durBeats, vel: st.vel });
            }
          }
        }
      }
      pos = end;
    }

    if (!rawNotes.length) return null;
    // Monophonic skyline selection if polyphonic MIDI
    rawNotes.sort((a, b) => a.startBeat - b.startBeat || b.midi - a.midi);
    const events = [];
    let cursor = rawNotes[0].startBeat;
    rawNotes.forEach(n => {
      if (n.startBeat < cursor - 0.05) return; // skip simultaneous lower harmony note
      const gap = n.startBeat - cursor;
      if (gap >= 0.12) {
        decomposeTicks(Math.round(gap * TICKS_PER_BEAT)).forEach(p => events.push(normalizeEvent({ midi: null, base: p.base, dots: p.dots })));
        cursor = n.startBeat;
      }
      const inf = inferRhythmFromBeats(n.beats);
      events.push(normalizeEvent({ midi: n.midi, base: inf.base, dots: inf.dots, tuplet: inf.tuplet }));
      cursor = n.startBeat + inf.beats;
    });
    const keyObj = detectKey(events);
    return { bpm, timeSig: '4/4', keyId: keyObj.id, events };
  }

  /* ---------------- Pause Blog Floating Player Helper ---------------- */
  function pauseSitePlayer() {
    const bgAudio = document.getElementById('player-audio');
    if (bgAudio && !bgAudio.paused) {
      try { bgAudio.pause(); } catch (_) {}
    }
  }

  /* ---------------- UI Mounting ---------------- */
  function initUI() {
    const root = document.getElementById('view-score');
    if (!root) return;

    const el = id => document.getElementById(id);
    const recordBtn = el('score-record-btn');
    const uploadInput = el('score-file-input');
    const dropzone = el('score-dropzone');
    const demoBtn = el('score-demo-btn');
    const engineSelect = el('score-engine-mode');
    const sourceModeSelect = el('score-source-mode');
    const metroToggle = el('score-metro-toggle');
    const recStatus = el('score-rec-status');
    const micBar = el('score-mic-bar');
    const tunerReadout = el('score-tuner');
    const aiProgressWrap = el('score-ai-progress');
    const aiProgressBar = el('score-ai-progress-bar');
    const aiProgressText = el('score-ai-progress-text');

    const trimPanel = el('score-trim-panel');
    const waveCanvas = el('score-waveform');
    const pitchCanvas = el('score-pitch-canvas');
    const trimStartSlider = el('score-trim-start');
    const trimEndSlider = el('score-trim-end');
    const trimInfo = el('score-trim-info');
    const origPlayBtn = el('score-orig-play');
    const analyzeBtn = el('score-analyze-btn');
    const sensSlider = el('score-sensitivity');

    const titleInput = el('score-title-input');
    const bpmInput = el('score-bpm');
    const bpmLockCheck = el('score-bpm-lock');
    const timeSigSelect = el('score-timesig');
    const gridSelect = el('score-grid');
    const keySelect = el('score-key');
    const labelSelect = el('score-label-mode');
    const octDownBtn = el('score-oct-down');
    const octUpBtn = el('score-oct-up');
    const semiDownBtn = el('score-semi-down');
    const semiUpBtn = el('score-semi-up');
    const transposeResetBtn = el('score-transpose-reset');
    const keyPresetWrap = el('score-key-presets');

    const sheetWrap = el('score-sheet');
    const sheetMeta = el('score-sheet-meta');
    const rangeHint = el('score-range-hint');
    const noteEditorBar = el('score-note-editor');
    const noteEditorLabel = el('score-note-editor-label');
    const fingerSelect = el('score-finger-select');
    const undoBtn = el('score-undo-btn');
    const redoBtn = el('score-redo-btn');

    const pianoWrap = el('score-piano');
    const pianoKeysEl = el('score-piano-keys');
    const pianoOctLabel = el('score-piano-oct-label');
    const pianoOctDownBtn = el('score-piano-oct-down');
    const pianoOctUpBtn = el('score-piano-oct-up');
    const pianoAppendCheck = el('score-piano-append');

    const newBlankBtn = el('score-new-blank');
    const importScoreInput = el('score-import-input');
    const draftSelect = el('score-draft-select');
    const saveDraftBtn = el('score-draft-save');
    const deleteDraftBtn = el('score-draft-delete');

    const playBtn = el('score-play-btn');
    const playFromSelBtn = el('score-play-from-sel');
    const stopBtn = el('score-stop-btn');
    const playMetroCheck = el('score-play-metro');
    const speedSelect = el('score-speed');
    const exportMidiBtn = el('score-export-midi');
    const exportXmlBtn = el('score-export-xml');
    const exportSvgBtn = el('score-export-svg');
    const printBtn = el('score-print-btn');

    const notationArea = el('score-notation-text');
    const notationApplyBtn = el('score-notation-apply');
    const statusBar = el('score-status');

    const DRAFTS_KEY = 'chococake-score-drafts-v1';

    // Workbench State
    const state = {
      audioSamples: null,   // Float32Array mono
      sampleRate: 44100,
      durationSec: 0,
      trimStart: 0,
      trimEnd: 0,
      rawNotes: [],         // raw analyzed notes { midi, startSec, durationSec }
      contour: [],          // detected pitch contour [{ t, midi }]
      events: [],           // editable timeline of normalized events
      engineMode: 'ai',     // 'ai' (Basic Pitch) | 'dsp' (YIN + Viterbi)
      sourceMode: 'treble', // 'treble' | 'vocal' | 'mixed'
      bpmLocked: false,
      title: DEMO_MELODY.title,
      bpm: DEMO_MELODY.bpm,
      timeSig: DEMO_MELODY.timeSig,
      grid: 8,
      baseKeyId: DEMO_MELODY.keyId,
      keyId: DEMO_MELODY.keyId,
      transpose: 0,
      labelMode: 'none',
      selectedIdx: -1,
      activeIdx: -1,
      defaultBase: 4,
      defaultDots: 0,
      defaultTuplet: 0,
      pianoBaseOct: 4,      // C4..C6
      isRecording: false,
      isPlayingScore: false,
      isPlayingOrig: false
    };

    const undoStack = [];
    const redoStack = [];
    function snapshotEvents() {
      return JSON.stringify({
        events: state.events,
        title: state.title,
        bpm: state.bpm,
        timeSig: state.timeSig,
        keyId: state.keyId,
        baseKeyId: state.baseKeyId,
        transpose: state.transpose
      });
    }
    function updateUndoBtns() {
      if (undoBtn) undoBtn.disabled = undoStack.length === 0;
      if (redoBtn) redoBtn.disabled = redoStack.length === 0;
    }
    function pushUndo() {
      undoStack.push(snapshotEvents());
      if (undoStack.length > 60) undoStack.shift();
      redoStack.length = 0;
      updateUndoBtns();
    }
    function applySnapshot(raw) {
      try {
        const s = JSON.parse(raw);
        state.events = (s.events || []).map(normalizeEvent);
        state.title = s.title || state.title;
        state.bpm = s.bpm || state.bpm;
        state.timeSig = s.timeSig || state.timeSig;
        state.keyId = s.keyId || state.keyId;
        state.baseKeyId = s.baseKeyId || state.baseKeyId;
        state.transpose = Number(s.transpose) || 0;
        if (state.selectedIdx >= state.events.length) state.selectedIdx = state.events.length - 1;
        renderScore();
      } catch (_) {}
    }
    function undo() {
      if (!undoStack.length) return;
      redoStack.push(snapshotEvents());
      applySnapshot(undoStack.pop());
      updateUndoBtns();
      setStatus('已撤销上一步修改');
    }
    function redo() {
      if (!redoStack.length) return;
      undoStack.push(snapshotEvents());
      applySnapshot(redoStack.pop());
      updateUndoBtns();
      setStatus('已重做修改');
    }

    let audioCtx = null;
    let origSource = null;
    let playbackTimers = [];
    let activeOscs = [];
    let mediaStream = null;
    let mediaRecorder = null;
    let recChunks = [];
    let recRaf = 0;
    let recStartMs = 0;
    let metroTimer = 0;
    let recAnalyser = null;
    let analysisToken = 0;
    let aiCache = null; // { sliceKey, frames, onsets, durationSec }

    function setAiProgress(visible, pct, label) {
      if (!aiProgressWrap) return;
      aiProgressWrap.hidden = !visible;
      if (aiProgressBar && pct !== undefined) aiProgressBar.style.width = `${Math.max(0, Math.min(100, Math.round(pct * 100)))}%`;
      if (aiProgressText && label !== undefined) aiProgressText.textContent = label;
    }

    function getAudioCtx() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    }

    function setStatus(msg, isWarn) {
      if (!statusBar) return;
      statusBar.textContent = msg || '';
      statusBar.classList.toggle('is-warn', !!isWarn);
    }

    function fmtSec(sec) {
      const s = Math.max(0, Number(sec) || 0);
      const m = Math.floor(s / 60);
      const r = (s % 60).toFixed(1).padStart(4, '0');
      return `${m}:${r}`;
    }

    /* ---- Synth tone (warm bowed string feel, dynamic & brightness aware) ---- */
    function playViolinTone(midi, startTime, durationSec, ctx, gainScale, brightScale) {
      if (!ctx || midi === null) return;
      const freq = midiToFreq(midi);
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.frequency.setValueAtTime(freq, startTime);
      osc2.detune.setValueAtTime(4, startTime);

      filter.type = 'lowpass';
      const br = brightScale || 1.0;
      filter.frequency.setValueAtTime(Math.min(6400, freq * 4.5 * br), startTime);
      filter.Q.setValueAtTime(1.2, startTime);

      const peak = (gainScale || 0.16);
      const atk = Math.min(br > 1.1 ? 0.018 : 0.048, durationSec * 0.22);
      const rel = Math.min(0.08, durationSec * 0.25);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(peak, startTime + atk);
      gain.gain.setValueAtTime(peak * 0.85, Math.max(startTime + atk, startTime + durationSec - rel));
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec + 0.02);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(startTime + durationSec + 0.03);
      osc2.stop(startTime + durationSec + 0.03);
      activeOscs.push(osc1, osc2);
    }

    function playClick(ctx, accent) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(accent ? 1200 : 880, now);
      g.gain.setValueAtTime(accent ? 0.14 : 0.08, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    }

    function stopAllPlayback() {
      playbackTimers.forEach(t => clearTimeout(t));
      playbackTimers = [];
      activeOscs.forEach(o => { try { o.stop(); } catch (_) {} });
      activeOscs = [];
      if (origSource) {
        try { origSource.stop(); } catch (_) {}
        origSource = null;
      }
      state.isPlayingScore = false;
      state.isPlayingOrig = false;
      state.activeIdx = -1;
      if (playBtn) playBtn.textContent = '▶ 试听乐谱';
      if (origPlayBtn) origPlayBtn.textContent = '▶ 试听选区原音';
      highlightActiveNote(-1);
    }

    function highlightActiveNote(idx) {
      if (!sheetWrap) return;
      sheetWrap.querySelectorAll('.score-ev.is-active').forEach(n => n.classList.remove('is-active'));
      if (idx >= 0) {
        sheetWrap.querySelectorAll(`.score-ev[data-source-idx="${idx}"]`).forEach(n => n.classList.add('is-active'));
      }
    }

    /* ---- Render score & sync controls ---- */
    function updateRangeHint() {
      if (!rangeHint) return;
      const pitched = state.events.filter(e => e.midi !== null).map(e => e.midi + state.transpose);
      if (!pitched.length) {
        rangeHint.hidden = true;
        return;
      }
      const minM = Math.min(...pitched);
      const maxM = Math.max(...pitched);
      const lowCount = pitched.filter(m => m < TREBLE_MIN_MIDI).length;
      if (lowCount > 0) {
        const minName = midiToSpell(minM, KEY_MAP[state.keyId].flats).name;
        rangeHint.hidden = false;
        rangeHint.className = 'score-range-hint is-warn';
        rangeHint.innerHTML = `检测到 ${lowCount} 个音偏低（最低 ${minName} < G3），建议点击上方「+1 八度」适配高音谱表舒适音域。`;
      } else {
        const minName = midiToSpell(minM, KEY_MAP[state.keyId].flats).name;
        const maxName = midiToSpell(maxM, KEY_MAP[state.keyId].flats).name;
        rangeHint.hidden = false;
        rangeHint.className = 'score-range-hint is-ok';
        rangeHint.textContent = `高音谱表音域适配良好：${minName} – ${maxName}（全音符均在 G3 以上）`;
      }
    }

    function updateNoteEditorBar() {
      if (!noteEditorBar) return;
      const ev = state.events[state.selectedIdx];
      noteEditorBar.hidden = false;
      noteEditorBar.classList.toggle('has-selection', !!ev);
      const keyObj = KEY_MAP[state.keyId] || KEY_MAP.C;
      if (!ev) {
        if (noteEditorLabel) noteEditorLabel.textContent = '点击谱面任意音符开始精修（上下拖动可调音高，或用快捷键 / 钢琴键录谱）';
      } else {
        const pitchLabel = ev.midi === null ? '休止符' : midiToSpell(ev.midi + state.transpose, keyObj.flats).name;
        const extras = [];
        if (ev.dyn) extras.push(ev.dyn);
        if (ev.hairpin === 'cresc') extras.push('渐强 <');
        if (ev.hairpin === 'dim') extras.push('渐弱 >');
        if (ev.artic) extras.push(ev.artic);
        if (ev.tie) extras.push('延音线');
        if (ev.slur) extras.push('连线');
        if (ev.bow) extras.push(ev.bow === 'down' ? '下弓 ⊓' : '上弓 ∨');
        if (ev.finger) extras.push(`指法 ${ev.finger}`);
        if (noteEditorLabel) {
          noteEditorLabel.textContent = `已选 #${state.selectedIdx + 1}：${pitchLabel} · ${formatRhythmLabel(ev)}${extras.length ? ' · ' + extras.join(' / ') : ''}`;
        }
      }
      // Sync active states across duration, dot, triplet, dynamic, hairpin, articulation, bowing & fingering buttons
      const activeBase = ev ? ev.base : state.defaultBase;
      const activeDots = ev ? ev.dots : state.defaultDots;
      const activeTuplet = ev ? ev.tuplet : state.defaultTuplet;
      noteEditorBar.querySelectorAll('button[data-base]').forEach(b => {
        b.classList.toggle('is-on', Number(b.dataset.base) === activeBase);
      });
      noteEditorBar.querySelectorAll('button[data-act="dot-1"]').forEach(b => b.classList.toggle('is-on', activeDots === 1));
      noteEditorBar.querySelectorAll('button[data-act="dot-2"]').forEach(b => b.classList.toggle('is-on', activeDots === 2));
      noteEditorBar.querySelectorAll('button[data-act="triplet"]').forEach(b => b.classList.toggle('is-on', activeTuplet === 3));
      noteEditorBar.querySelectorAll('button[data-act="toggle-tie"]').forEach(b => b.classList.toggle('is-on', !!(ev && ev.tie)));
      noteEditorBar.querySelectorAll('button[data-act="toggle-slur"]').forEach(b => b.classList.toggle('is-on', !!(ev && ev.slur)));
      noteEditorBar.querySelectorAll('button[data-act="toggle-rest"]').forEach(b => b.classList.toggle('is-on', !!(ev && ev.midi === null)));
      noteEditorBar.querySelectorAll('button[data-dyn]').forEach(b => b.classList.toggle('is-on', !!(ev && ev.dyn === b.dataset.dyn)));
      noteEditorBar.querySelectorAll('button[data-hairpin]').forEach(b => b.classList.toggle('is-on', !!(ev && ev.hairpin === b.dataset.hairpin)));
      noteEditorBar.querySelectorAll('button[data-artic]').forEach(b => b.classList.toggle('is-on', !!(ev && ev.artic === b.dataset.artic)));
      noteEditorBar.querySelectorAll('button[data-bow]').forEach(b => b.classList.toggle('is-on', !!(ev && ev.bow === b.dataset.bow)));
      if (fingerSelect) fingerSelect.value = ev ? (ev.finger || '') : '';
      updateUndoBtns();
    }

    function renderScore() {
      const keyObj = KEY_MAP[state.keyId] || KEY_MAP.C;
      state.events = state.events.map(normalizeEvent);
      const measures = buildMeasures(state.events, state.timeSig, state.transpose);
      const barsPerLine = (window.innerWidth && window.innerWidth < 680) ? 2 : 4;
      if (sheetWrap) {
        if (!measures.length) {
          sheetWrap.innerHTML = '<div class="score-empty"><p>还没有音符。点击下方「＋ 插入音符」、打开钢琴键盘，或录制/上传音频开始。</p></div>';
        } else {
          sheetWrap.innerHTML = renderScoreSVG(measures, {
            keyId: state.keyId,
            timeSig: state.timeSig,
            labelMode: state.labelMode,
            selectedSourceIdx: state.selectedIdx,
            activeSourceIdx: state.activeIdx,
            barsPerLine
          });
        }
      }
      if (sheetMeta) {
        const shiftText = state.transpose === 0 ? '' : ` · 移调 ${state.transpose > 0 ? '+' : ''}${state.transpose} 半音`;
        sheetMeta.textContent = `${keyObj.label} · ${state.timeSig} · ♩= ${state.bpm}${shiftText} · 共 ${measures.length} 小节 / ${state.events.length} 音符`;
      }
      if (notationArea) {
        const shiftedEvents = state.events.map(e => Object.assign({}, e, { midi: e.midi === null ? null : e.midi + state.transpose }));
        notationArea.value = serializeNotation(shiftedEvents, state.timeSig, keyObj.flats);
      }
      if (bpmInput) bpmInput.value = String(state.bpm);
      if (timeSigSelect) timeSigSelect.value = state.timeSig;
      if (gridSelect) gridSelect.value = String(state.grid);
      if (keySelect) keySelect.value = state.keyId;
      if (labelSelect) labelSelect.value = state.labelMode;
      if (titleInput && titleInput.value !== state.title) titleInput.value = state.title;
      updateRangeHint();
      updateNoteEditorBar();
    }

    /* ---- Waveform Canvas ---- */
    function drawWaveform() {
      if (!waveCanvas || !state.audioSamples) return;
      const ctx = waveCanvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = waveCanvas.clientWidth || 720;
      const cssH = 96;
      waveCanvas.width = cssW * dpr;
      waveCanvas.height = cssH * dpr;
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const samples = state.audioSamples;
      const total = samples.length;
      const step = Math.max(1, Math.floor(total / cssW));
      const mid = cssH / 2;
      const startRatio = state.durationSec > 0 ? state.trimStart / state.durationSec : 0;
      const endRatio = state.durationSec > 0 ? state.trimEnd / state.durationSec : 1;
      const sx = startRatio * cssW;
      const ex = endRatio * cssW;

      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      ctx.fillStyle = isLight ? 'rgba(181,114,47,0.12)' : 'rgba(232,161,92,0.14)';
      ctx.fillRect(sx, 0, Math.max(2, ex - sx), cssH);

      for (let x = 0; x < cssW; x++) {
        const off = x * step;
        let peak = 0;
        for (let i = 0; i < step && off + i < total; i++) {
          const v = Math.abs(samples[off + i]);
          if (v > peak) peak = v;
        }
        const h = Math.max(1.5, peak * (cssH - 12));
        const inSel = x >= sx && x <= ex;
        ctx.fillStyle = inSel
          ? (isLight ? '#b5722f' : '#e8a15c')
          : (isLight ? 'rgba(48,37,31,0.22)' : 'rgba(236,229,218,0.22)');
        ctx.fillRect(x, mid - h / 2, 1, h);
      }

      // Trim boundary lines
      ctx.fillStyle = isLight ? '#8f561d' : '#ffcf9a';
      ctx.fillRect(sx, 0, 2, cssH);
      ctx.fillRect(Math.max(0, ex - 2), 0, 2, cssH);

      if (trimInfo) {
        const selLen = Math.max(0, state.trimEnd - state.trimStart);
        trimInfo.textContent = `选区：${fmtSec(state.trimStart)} – ${fmtSec(state.trimEnd)}（共 ${selLen.toFixed(1)} 秒 / 总长 ${fmtSec(state.durationSec)}）`;
      }
    }

    function loadAudioBuffer(samples, sampleRate, name) {
      stopAllPlayback();
      aiCache = null;
      state.audioSamples = samples;
      state.sampleRate = sampleRate;
      state.durationSec = samples.length / sampleRate;
      state.trimStart = 0;
      state.trimEnd = Math.min(state.durationSec, 45); // default cap to first 45s for snappy UX
      if (name) state.title = name.replace(/\.[^.]+$/, '');
      if (trimPanel) trimPanel.hidden = false;
      if (trimStartSlider) {
        trimStartSlider.max = state.durationSec.toFixed(2);
        trimStartSlider.value = '0';
      }
      if (trimEndSlider) {
        trimEndSlider.max = state.durationSec.toFixed(2);
        trimEndSlider.value = state.trimEnd.toFixed(2);
      }
      drawWaveform();
      runAnalysis();
    }

    function drawPitchContour(selDuration) {
      if (!pitchCanvas) return;
      const ctx = pitchCanvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = pitchCanvas.clientWidth || 720;
      const cssH = 84;
      pitchCanvas.width = cssW * dpr;
      pitchCanvas.height = cssH * dpr;
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const voiced = state.contour.filter(pt => pt.midi !== null);
      if (!voiced.length || !selDuration) return;
      const minM = Math.min(...voiced.map(v => v.midi)) - 2;
      const maxM = Math.max(...voiced.map(v => v.midi)) + 2;
      const spanM = Math.max(8, maxM - minM);
      const yForM = m => cssH - 8 - ((m - minM) / spanM) * (cssH - 16);
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';

      // Detected raw contour dots
      ctx.fillStyle = isLight ? 'rgba(48,37,31,0.32)' : 'rgba(236,229,218,0.32)';
      voiced.forEach(pt => {
        const x = (pt.t / selDuration) * cssW;
        const y = yForM(pt.midi);
        ctx.fillRect(x, y - 1, 2, 2);
      });

      // Segmented note bars
      ctx.fillStyle = isLight ? '#b5722f' : '#e8a15c';
      state.rawNotes.forEach(n => {
        const x = (n.startSec / selDuration) * cssW;
        const w = Math.max(3, (n.durationSec / selDuration) * cssW - 1);
        const y = yForM(n.midi);
        ctx.fillRect(x, y - 2.5, w, 5);
      });
    }

    function applyAnalysisResult(res, selDuration, engineTag) {
      state.rawNotes = res.notes;
      state.contour = res.contour || [];
      drawPitchContour(selDuration);
      if (!res.notes.length) {
        state.events = [];
        state.selectedIdx = -1;
        renderScore();
        setStatus('这段音频里没有识别到清晰旋律（可切换音源模式、调高灵敏度或切换识别引擎再试）。', true);
        return;
      }
      if (!state.bpmLocked) state.bpm = res.bpm;
      state.baseKeyId = res.key.id;
      state.keyId = res.key.id;
      state.transpose = 0;

      // Auto-suggest +1 octave if median pitch is below G3 (common for humming)
      const medMidi = medianOf(res.notes.map(n => n.midi));
      if (medMidi < TREBLE_MIN_MIDI) state.transpose = 12;

      state.events = quantizeNotes(state.rawNotes, { bpm: state.bpm, grid: state.grid });
      state.selectedIdx = -1;
      renderScore();
      const octNote = state.transpose === 12 ? ' · 自动+8度适配高音谱表' : '';
      const tuneNote = res.tuningCents && Math.abs(res.tuningCents) >= 8 ? ` · 音准校准 ${res.tuningCents > 0 ? '+' : ''}${res.tuningCents} 音分` : '';
      const bpmNote = state.bpmLocked ? `锁定速度 ${state.bpm} BPM` : `估算速度 ${state.bpm} BPM`;
      setStatus(`[${engineTag}] 提取 ${res.notes.length} 个音符，${bpmNote}，推测调号 ${res.key.label}${tuneNote}${octNote}`);
    }

    async function runAnalysis() {
      if (!state.audioSamples) return;
      const startIdx = Math.max(0, Math.floor(state.trimStart * state.sampleRate));
      const endIdx = Math.min(state.audioSamples.length, Math.ceil(state.trimEnd * state.sampleRate));
      if (endIdx - startIdx < 2048) {
        setStatus('选区太短了，请至少选择 0.5 秒以上的旋律。', true);
        return;
      }
      const slice = state.audioSamples.subarray(startIdx, endIdx);
      const selDuration = (endIdx - startIdx) / state.sampleRate;
      const sensitivity = sensSlider ? Number(sensSlider.value) / 100 : 0.55;
      const myToken = ++analysisToken;

      if (state.engineMode === 'ai') {
        const sliceKey = `${state.audioSamples.length}:${state.sampleRate}:${startIdx}:${endIdx}`;
        const profile = SOURCE_PROFILES[state.sourceMode] || SOURCE_PROFILES.treble;
        try {
          let frames, onsets;
          if (aiCache && aiCache.sliceKey === sliceKey) {
            frames = aiCache.frames;
            onsets = aiCache.onsets;
          } else {
            setAiProgress(true, 0.05, '正在准备 AI 引擎…');
            setStatus('正在加载 / 运行 Basic Pitch 神经网络识别…');
            const bp = await ensureBasicPitch(msg => {
              if (myToken === analysisToken) setAiProgress(true, 0.15, msg);
            });
            if (myToken !== analysisToken) return;
            setAiProgress(true, 0.25, '正在重采样并校准音量…');
            const normSlice = normalizeAudio(slice, 0.88, 16).samples;
            const resampled = await resampleTo22050(normSlice, state.sampleRate);
            if (myToken !== analysisToken) return;
            frames = [];
            onsets = [];
            await bp.evaluateModel(
              resampled,
              (f, o) => {
                for (let i = 0; i < f.length; i++) frames.push(f[i]);
                for (let i = 0; i < o.length; i++) onsets.push(o[i]);
              },
              pct => {
                if (myToken === analysisToken) {
                  setAiProgress(true, 0.25 + pct * 0.72, `AI 识别中 ${Math.round(pct * 100)}%…`);
                }
              }
            );
            if (myToken !== analysisToken) return;
            aiCache = { sliceKey, frames, onsets, durationSec: selDuration };
          }
          setAiProgress(false);
          const onsetThresh = Math.max(0.25, 0.68 - sensitivity * 0.36);
          const frameThresh = Math.max(0.16, 0.48 - sensitivity * 0.28);
          const rawBp = window.BasicPitchLib.noteFramesToTime(
            window.BasicPitchLib.outputToNotesPoly(
              frames,
              onsets,
              onsetThresh,
              frameThresh,
              5,
              true,
              profile.maxFreq,
              profile.minFreq,
              true,
              11
            )
          );
          const extracted = extractMelodySkyline(rawBp, {
            sourceMode: state.sourceMode,
            sensitivity
          });
          const bpm = estimateBpm(extracted.notes);
          const key = detectKey(extracted.notes);
          applyAnalysisResult({ notes: extracted.notes, bpm, key, contour: extracted.contour }, selDuration, 'AI Basic Pitch');
          return;
        } catch (err) {
          if (myToken !== analysisToken) return;
          setAiProgress(false);
          setStatus('AI 模型加载或推理失败，已自动切回极速本地算法继续识别。', true);
          // Graceful fallback to local DSP v2
        }
      }

      setAiProgress(false);
      const res = analyzeAudioSamples(slice, state.sampleRate, {
        sensitivity,
        sourceMode: state.sourceMode
      });
      applyAnalysisResult(res, selDuration, '极速算法 v2');
    }

    function reQuantize() {
      if (!state.rawNotes.length) { renderScore(); return; }
      state.events = quantizeNotes(state.rawNotes, { bpm: state.bpm, grid: state.grid });
      state.selectedIdx = -1;
      renderScore();
    }

    /* ---- Upload / Decode (Audio + MIDI + MusicXML!) ---- */
    async function handleFile(file) {
      if (!file) return;
      const lower = (file.name || '').toLowerCase();
      if (lower.endsWith('.mid') || lower.endsWith('.midi')) {
        try {
          const buf = await file.arrayBuffer();
          const parsed = parseMidiBytes(new Uint8Array(buf));
          if (!parsed || !parsed.events.length) throw new Error('empty');
          pushUndo();
          state.rawNotes = [];
          state.events = parsed.events;
          state.title = file.name.replace(/\.[^.]+$/, '');
          state.bpm = parsed.bpm;
          state.timeSig = parsed.timeSig;
          state.baseKeyId = parsed.keyId;
          state.keyId = parsed.keyId;
          state.transpose = 0;
          state.selectedIdx = 0;
          if (trimPanel) trimPanel.hidden = true;
          renderScore();
          setStatus(`已导入 MIDI 乐谱「${file.name}」（共 ${parsed.events.length} 个音符/休止符）`);
        } catch (_) {
          setStatus('MIDI 解析失败，请确认文件为标准 .mid 格式。', true);
        }
        return;
      }
      if (lower.endsWith('.musicxml') || lower.endsWith('.xml')) {
        try {
          const txt = await file.text();
          const parsed = parseMusicXml(txt);
          if (!parsed || !parsed.events.length) throw new Error('empty');
          pushUndo();
          state.rawNotes = [];
          state.events = parsed.events;
          state.title = parsed.title || file.name.replace(/\.[^.]+$/, '');
          state.bpm = parsed.bpm;
          state.timeSig = parsed.timeSig;
          state.baseKeyId = parsed.keyId;
          state.keyId = parsed.keyId;
          state.transpose = 0;
          state.selectedIdx = 0;
          if (trimPanel) trimPanel.hidden = true;
          renderScore();
          setStatus(`已导入 MusicXML 乐谱「${file.name}」（共 ${parsed.events.length} 个音符/休止符）`);
        } catch (_) {
          setStatus('MusicXML 解析失败，请确认文件为未压缩的 .musicxml / .xml 格式。', true);
        }
        return;
      }
      setStatus(`正在解码「${file.name}」…`);
      try {
        const ctx = getAudioCtx();
        if (!ctx) throw new Error('当前浏览器不支持 Web Audio API');
        const arrBuf = await file.arrayBuffer();
        const audioBuf = await ctx.decodeAudioData(arrBuf);
        const rawMono = extractActiveMono(audioBuf);
        const norm = normalizeAudio(rawMono, 0.88, 12);
        loadAudioBuffer(norm.samples, audioBuf.sampleRate, file.name);
      } catch (err) {
        setStatus('文件解码失败，支持音频（MP3/WAV/M4A/OGG）或乐谱（MIDI / MusicXML）。', true);
      }
    }

    /* ---- Microphone Recording ---- */
    function stopRecording() {
      if (!state.isRecording) return;
      state.isRecording = false;
      clearInterval(metroTimer);
      cancelAnimationFrame(recRaf);
      if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        try { mediaRecorder.stop(); } catch (_) {}
      }
      if (mediaStream) {
        mediaStream.getTracks().forEach(t => t.stop());
        mediaStream = null;
      }
      if (recordBtn) {
        recordBtn.classList.remove('is-recording');
        recordBtn.innerHTML = '● 麦克风录制旋律';
      }
      if (recStatus) recStatus.textContent = '';
      if (micBar) micBar.style.width = '0%';
      if (tunerReadout) tunerReadout.textContent = '待机';
    }

    async function startRecording() {
      if (state.isRecording) { stopRecording(); return; }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStatus('当前环境不支持麦克风录制（请通过 HTTPS 或 localhost 访问）。', true);
        return;
      }
      stopAllPlayback();
      pauseSitePlayer();
      try {
        const ctx = getAudioCtx();
        mediaStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        });
        const src = ctx.createMediaStreamSource(mediaStream);
        recAnalyser = ctx.createAnalyser();
        recAnalyser.fftSize = 2048;
        src.connect(recAnalyser);

        recChunks = [];
        mediaRecorder = new MediaRecorder(mediaStream);
        mediaRecorder.ondataavailable = e => { if (e.data && e.data.size > 0) recChunks.push(e.data); };
        mediaRecorder.onstop = async () => {
          if (!recChunks.length) return;
          setStatus('正在分析录音旋律…');
          try {
            const blob = new Blob(recChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
            const arrBuf = await blob.arrayBuffer();
            const audioBuf = await ctx.decodeAudioData(arrBuf);
            const rawMono = extractActiveMono(audioBuf);
            // Automatically normalize quiet raw microphone recordings up to clean studio level (~-1 dB)
            const norm = normalizeAudio(rawMono, 0.88, 24);
            const now = new Date();
            const stamp = `${now.getMonth() + 1}月${now.getDate()}日 ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} 录音`;
            loadAudioBuffer(norm.samples, audioBuf.sampleRate, stamp);
            if (norm.gainDb >= 3 && statusBar) {
              statusBar.textContent = (statusBar.textContent || '') + `（录音已自动增益 +${norm.gainDb} dB）`;
            }
          } catch (e) {
            setStatus('录音解码失败，请重试或换一个浏览器。', true);
          }
        };
        mediaRecorder.start();
        state.isRecording = true;
        recStartMs = Date.now();
        if (recordBtn) {
          recordBtn.classList.add('is-recording');
          recordBtn.innerHTML = '■ 停止录制并转谱';
        }
        setStatus('正在录制：请清晰哼唱或演奏单音旋律，完成后点击停止。');

        // Optional metronome (auto-lock BPM so user's recorded tempo is preserved!)
        if (metroToggle && metroToggle.checked) {
          state.bpmLocked = true;
          if (bpmLockCheck) bpmLockCheck.checked = true;
          const ts = TIME_SIGS[state.timeSig] || TIME_SIGS['4/4'];
          let beat = 0;
          const intervalMs = Math.round(60000 / Math.max(40, Math.min(200, state.bpm)));
          playClick(ctx, true);
          metroTimer = window.setInterval(() => {
            beat = (beat + 1) % ts.beats;
            playClick(ctx, beat === 0);
          }, intervalMs);
        }

        // Live tuner + timer loop
        const timeBuf = new Float32Array(recAnalyser.fftSize);
        const activeProfile = SOURCE_PROFILES[state.sourceMode] || SOURCE_PROFILES.treble;
        const loop = () => {
          if (!state.isRecording) return;
          const elapsed = (Date.now() - recStartMs) / 1000;
          if (recStatus) recStatus.textContent = `REC ${fmtSec(elapsed)}`;
          recAnalyser.getFloatTimeDomainData(timeBuf);
          let sum = 0;
          for (let i = 0; i < timeBuf.length; i++) sum += timeBuf[i] * timeBuf[i];
          const rms = Math.sqrt(sum / timeBuf.length);
          if (micBar) {
            const pct = Math.min(100, Math.round(Math.sqrt(rms * 8) * 100));
            micBar.style.width = pct + '%';
          }
          if (rms > 0.003) {
            const p = detectPitchYIN(timeBuf, ctx.sampleRate, {
              threshold: 0.24,
              minFreq: activeProfile.minFreq,
              maxFreq: activeProfile.maxFreq
            });
            if (p && tunerReadout) {
              const sp = midiToSpell(freqToMidiFloat(p.freq), KEY_MAP[state.keyId].flats);
              tunerReadout.textContent = `${sp.name} · ${Math.round(p.freq)} Hz`;
            }
          }
          if (elapsed >= 60) { stopRecording(); return; }
          recRaf = requestAnimationFrame(loop);
        };
        recRaf = requestAnimationFrame(loop);
      } catch (err) {
        setStatus('无法访问麦克风，请检查浏览器麦克风权限设置。', true);
        stopRecording();
      }
    }

    /* ---- Score & Original Audio Playback (Expression-Aware!) ---- */
    function playScore(fromSelected) {
      if (state.isPlayingScore) { stopAllPlayback(); return; }
      if (!state.events.length) return;
      stopAllPlayback();
      pauseSitePlayer();
      const ctx = getAudioCtx();
      if (!ctx) return;

      const startIdx = (fromSelected && state.selectedIdx >= 0 && state.selectedIdx < state.events.length) ? state.selectedIdx : 0;
      const resolvedAll = resolvePlaybackEvents(state.events, state.transpose);
      const resolved = resolvedAll.filter(ev => ev.endSourceIdx >= startIdx);
      if (!resolved.length) return;

      const speed = speedSelect ? Number(speedSelect.value) || 1 : 1;
      const beatSec = (60 / state.bpm) / speed;
      const startCtxTime = ctx.currentTime + 0.08;
      let offsetSec = 0;
      state.isPlayingScore = true;
      if (playBtn) playBtn.textContent = '❚❚ 暂停试听';

      resolved.forEach(ev => {
        const durSec = Math.max(0.055, ev.beats * beatSec);
        if (ev.midi !== null) {
          playViolinTone(ev.midi, startCtxTime + offsetSec, Math.max(0.04, durSec * ev.gate), ctx, ev.gain, ev.bright);
        }
        const delayMs = Math.max(0, Math.round((offsetSec + 0.06) * 1000));
        playbackTimers.push(setTimeout(() => {
          state.activeIdx = ev.sourceIdx;
          highlightActiveNote(ev.sourceIdx);
        }, delayMs));
        offsetSec += durSec;
      });

      // Optional metronome click track during score playback
      if (playMetroCheck && playMetroCheck.checked) {
        const ts = TIME_SIGS[state.timeSig] || TIME_SIGS['4/4'];
        const totalBeats = Math.ceil(offsetSec / beatSec);
        for (let b = 0; b < totalBeats; b++) {
          const delayMs = Math.max(0, Math.round((b * beatSec + 0.06) * 1000));
          playbackTimers.push(setTimeout(() => {
            if (state.isPlayingScore) playClick(ctx, b % ts.beats === 0);
          }, delayMs));
        }
      }

      playbackTimers.push(setTimeout(() => {
        stopAllPlayback();
      }, Math.round((offsetSec + 0.25) * 1000)));
    }

    function playOriginalSelection() {
      if (state.isPlayingOrig) { stopAllPlayback(); return; }
      if (!state.audioSamples) return;
      stopAllPlayback();
      pauseSitePlayer();
      const ctx = getAudioCtx();
      if (!ctx) return;
      const startIdx = Math.max(0, Math.floor(state.trimStart * state.sampleRate));
      const endIdx = Math.min(state.audioSamples.length, Math.ceil(state.trimEnd * state.sampleRate));
      if (endIdx <= startIdx) return;
      const len = endIdx - startIdx;
      const buf = ctx.createBuffer(1, len, state.sampleRate);
      buf.getChannelData(0).set(state.audioSamples.subarray(startIdx, endIdx));
      origSource = ctx.createBufferSource();
      origSource.buffer = buf;
      origSource.connect(ctx.destination);
      origSource.onended = () => {
        state.isPlayingOrig = false;
        origSource = null;
        if (origPlayBtn) origPlayBtn.textContent = '▶ 试听选区原音';
      };
      state.isPlayingOrig = true;
      if (origPlayBtn) origPlayBtn.textContent = '■ 停止原音';
      origSource.start();
    }

    /* ---- Exports ---- */
    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function exportMidi() {
      if (!state.events.length) return;
      const bytes = exportMidiBytes(state.events, { bpm: state.bpm, transposeSemitones: state.transpose });
      const safeName = (state.title || 'melody-score').replace(/[\\/:*?"<>|]+/g, '-');
      downloadBlob(new Blob([bytes], { type: 'audio/midi' }), safeName + '.mid');
      setStatus(`已导出 MIDI 文件：${safeName}.mid`);
    }

    function exportXml() {
      if (!state.events.length) return;
      const xml = exportMusicXml(state.events, {
        title: state.title,
        bpm: state.bpm,
        timeSig: state.timeSig,
        keyId: state.keyId,
        transposeSemitones: state.transpose
      });
      const safeName = (state.title || 'melody-score').replace(/[\\/:*?"<>|]+/g, '-');
      downloadBlob(new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml;charset=utf-8' }), safeName + '.musicxml');
      setStatus(`已导出 MusicXML 乐谱：${safeName}.musicxml（可直接用 MuseScore 打开）`);
    }

    function exportSvg() {
      if (!state.events.length) return;
      const measures = buildMeasures(state.events, state.timeSig, state.transpose);
      const rawSvg = renderScoreSVG(measures, {
        keyId: state.keyId,
        timeSig: state.timeSig,
        labelMode: state.labelMode,
        barsPerLine: 4,
        exportTitle: `${state.title} · ${(KEY_MAP[state.keyId] || KEY_MAP.C).label} · ♩=${state.bpm}`
      });
      const inlineStyle = `<style>
        svg { background: #ffffff; font-family: Georgia, serif; }
        .svg-title { font-size: 16px; font-weight: 600; fill: #111; }
        .staff-line { stroke: #333; stroke-width: 1; }
        .bar-line { stroke: #333; stroke-width: 1.2; }
        .bar-line-final { stroke: #111; stroke-width: 3; }
        .bar-num { font: 10px monospace; fill: #666; }
        .clef-path, .note-head, .note-dot, .rest-fill, .key-acc, .time-sig, .note-acc, .score-artic-fill, .score-finger, .score-tuplet-num { fill: #111; }
        .note-head-hollow { fill: #fff; stroke: #111; stroke-width: 1.7; }
        .note-stem, .note-flag, .ledger-line, .rest-stroke, .note-tie, .score-artic-stroke, .score-hairpin, .score-slur, .score-bow, .score-tuplet-bracket { stroke: #111; stroke-width: 1.4; stroke-linecap: round; }
        .score-bow-thick { stroke: #111; stroke-width: 3; }
        .score-beam { stroke: #111; stroke-width: 3.6; stroke-linecap: butt; }
        .score-beam-sub { stroke-width: 2.8; }
        .score-dyn { font: italic bold 14px Georgia, serif; fill: #111; }
        .score-finger { font: 10px monospace; }
        .score-tuplet-num { font: italic bold 11px Georgia, serif; }
        .time-sig { font: bold 18px Georgia, serif; }
        .key-acc, .note-acc { font: 15px Georgia, serif; }
        .note-label { font: 10px monospace; fill: #555; }
        .is-oor .note-head, .is-oor .note-label { fill: #c63b1e; }
      </style>`;
      const standalone = rawSvg.replace('>', '>' + inlineStyle);
      const safeName = (state.title || 'melody-score').replace(/[\\/:*?"<>|]+/g, '-');
      downloadBlob(new Blob([standalone], { type: 'image/svg+xml;charset=utf-8' }), safeName + '.svg');
      setStatus(`已导出 SVG 乐谱：${safeName}.svg`);
    }

    /* ---- Local Drafts (localStorage) ---- */
    function loadDrafts() {
      try {
        const d = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '[]');
        return Array.isArray(d) ? d : [];
      } catch (_) { return []; }
    }
    function saveDraftsList(list) {
      try { localStorage.setItem(DRAFTS_KEY, JSON.stringify(list.slice(0, 30))); } catch (_) {}
    }
    function refreshDraftSelect() {
      if (!draftSelect) return;
      const list = loadDrafts();
      draftSelect.innerHTML = '<option value="">本地草稿箱 (' + list.length + ')</option>' +
        list.map((d, i) => `<option value="${i}">${escXml(d.title || '未命名')} (${d.events.length}音 · ${d.savedAt || ''})</option>`).join('');
    }
    refreshDraftSelect();

    /* ---- Audition Helper ---- */
    function auditionMidi(midi, gainScale) {
      if (midi === null || midi === undefined) return;
      const ctx = getAudioCtx();
      if (ctx) playViolinTone(midi, ctx.currentTime + 0.01, 0.30, ctx, gainScale || 0.14);
    }

    /* ---- Mini Piano Keyboard ---- */
    function renderPiano() {
      if (!pianoKeysEl) return;
      const baseMidi = (state.pianoBaseOct + 1) * 12; // C of baseOct
      if (pianoOctLabel) pianoOctLabel.textContent = `C${state.pianoBaseOct} – C${state.pianoBaseOct + 2}`;
      const whiteOffsets = [0, 2, 4, 5, 7, 9, 11];
      const blackAfter = { 0: 1, 2: 3, 5: 6, 7: 8, 9: 10 };
      const keyNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
      const html = [];
      for (let oct = 0; oct < 2; oct++) {
        whiteOffsets.forEach(off => {
          const m = baseMidi + oct * 12 + off;
          const lbl = off === 0 ? `C${state.pianoBaseOct + oct}` : keyNames[off];
          html.push(`<div class="score-pkey-group"><button type="button" class="score-pkey is-white" data-midi="${m}" aria-label="${keyNames[off]}${state.pianoBaseOct + oct}"><span>${lbl}</span></button>`);
          if (blackAfter[off] !== undefined) {
            const bm = baseMidi + oct * 12 + blackAfter[off];
            html.push(`<button type="button" class="score-pkey is-black" data-midi="${bm}" aria-label="${keyNames[blackAfter[off]]}${state.pianoBaseOct + oct}"></button>`);
          }
          html.push('</div>');
        });
      }
      // Top C
      const topC = baseMidi + 24;
      html.push(`<div class="score-pkey-group"><button type="button" class="score-pkey is-white" data-midi="${topC}" aria-label="C${state.pianoBaseOct + 2}"><span>C${state.pianoBaseOct + 2}</span></button></div>`);
      pianoKeysEl.innerHTML = html.join('');
    }
    renderPiano();

    /* ---- Event Wiring ---- */
    if (recordBtn) recordBtn.addEventListener('click', startRecording);
    if (uploadInput) uploadInput.addEventListener('change', e => {
      if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
      e.target.value = '';
    });
    if (dropzone) {
      ['dragenter', 'dragover'].forEach(ev => dropzone.addEventListener(ev, e => {
        e.preventDefault();
        dropzone.classList.add('is-dragover');
      }));
      ['dragleave', 'drop'].forEach(ev => dropzone.addEventListener(ev, e => {
        e.preventDefault();
        dropzone.classList.remove('is-dragover');
      }));
      dropzone.addEventListener('drop', e => {
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) handleFile(f);
      });
    }
    if (demoBtn) demoBtn.addEventListener('click', () => {
      stopAllPlayback();
      state.rawNotes = [];
      state.events = DEMO_MELODY.events.map(e => Object.assign({}, e));
      state.title = DEMO_MELODY.title;
      state.bpm = DEMO_MELODY.bpm;
      state.timeSig = DEMO_MELODY.timeSig;
      state.baseKeyId = DEMO_MELODY.keyId;
      state.keyId = DEMO_MELODY.keyId;
      state.transpose = 0;
      state.selectedIdx = -1;
      if (trimPanel) trimPanel.hidden = true;
      renderScore();
      setStatus('已加载示例曲《欢乐颂》（D 大调），可点击音符编辑、切换调号、试听或打印。');
    });

    if (trimStartSlider) trimStartSlider.addEventListener('input', () => {
      state.trimStart = Math.min(Number(trimStartSlider.value), Math.max(0, state.trimEnd - 0.5));
      trimStartSlider.value = state.trimStart.toFixed(2);
      drawWaveform();
    });
    if (trimEndSlider) trimEndSlider.addEventListener('input', () => {
      state.trimEnd = Math.max(Number(trimEndSlider.value), Math.min(state.durationSec, state.trimStart + 0.5));
      trimEndSlider.value = state.trimEnd.toFixed(2);
      drawWaveform();
    });
    if (origPlayBtn) origPlayBtn.addEventListener('click', playOriginalSelection);
    if (analyzeBtn) analyzeBtn.addEventListener('click', runAnalysis);

    if (engineSelect) engineSelect.addEventListener('change', () => {
      state.engineMode = engineSelect.value === 'dsp' ? 'dsp' : 'ai';
      if (state.audioSamples) runAnalysis();
    });
    if (sourceModeSelect) sourceModeSelect.addEventListener('change', () => {
      state.sourceMode = sourceModeSelect.value in SOURCE_PROFILES ? sourceModeSelect.value : 'treble';
      if (state.audioSamples) runAnalysis();
    });
    if (sensSlider) sensSlider.addEventListener('change', () => {
      if (state.audioSamples) runAnalysis();
    });
    if (bpmLockCheck) bpmLockCheck.addEventListener('change', () => {
      state.bpmLocked = !!bpmLockCheck.checked;
    });
    if (titleInput) titleInput.addEventListener('input', () => { state.title = titleInput.value; });
    if (bpmInput) bpmInput.addEventListener('change', () => {
      state.bpm = Math.max(40, Math.min(220, Number(bpmInput.value) || 100));
      state.bpmLocked = true;
      if (bpmLockCheck) bpmLockCheck.checked = true;
      reQuantize();
    });
    if (timeSigSelect) timeSigSelect.addEventListener('change', () => {
      state.timeSig = timeSigSelect.value;
      renderScore();
    });
    if (gridSelect) gridSelect.addEventListener('change', () => {
      state.grid = Number(gridSelect.value) || 8;
      reQuantize();
    });
    if (keySelect) keySelect.addEventListener('change', () => {
      state.keyId = keySelect.value;
      renderScore();
    });
    if (labelSelect) labelSelect.addEventListener('change', () => {
      state.labelMode = labelSelect.value;
      renderScore();
    });

    function shiftTranspose(delta) {
      state.transpose = Math.max(-24, Math.min(24, state.transpose + delta));
      // Update displayed key signature smoothly if shifting by non-octave
      const baseKey = KEY_MAP[state.baseKeyId] || KEY_MAP.C;
      const targetPc = ((baseKey.pc + state.transpose) % 12 + 12) % 12;
      const matched = KEYS.find(k => k.pc === targetPc);
      if (matched) state.keyId = matched.id;
      renderScore();
    }
    if (octDownBtn) octDownBtn.addEventListener('click', () => shiftTranspose(-12));
    if (octUpBtn) octUpBtn.addEventListener('click', () => shiftTranspose(12));
    if (semiDownBtn) semiDownBtn.addEventListener('click', () => shiftTranspose(-1));
    if (semiUpBtn) semiUpBtn.addEventListener('click', () => shiftTranspose(1));
    if (transposeResetBtn) transposeResetBtn.addEventListener('click', () => {
      state.transpose = 0;
      state.keyId = state.baseKeyId;
      renderScore();
    });

    // Common key signature one-click presets
    if (keyPresetWrap) {
      keyPresetWrap.addEventListener('click', e => {
        const btn = e.target.closest('button[data-target-key]');
        if (!btn) return;
        const targetId = btn.dataset.targetKey;
        const baseKey = KEY_MAP[state.baseKeyId] || KEY_MAP.C;
        const targetKey = KEY_MAP[targetId];
        if (!targetKey) return;
        let diff = (targetKey.pc - baseKey.pc + 12) % 12;
        if (diff > 6) diff -= 12; // shortest transposition distance
        const curOctaves = Math.round((state.transpose - diff) / 12) * 12;
        state.transpose = Math.max(-24, Math.min(24, diff + curOctaves));
        state.keyId = targetKey.id;
        renderScore();
        setStatus(`已移调至 ${targetKey.label}`);
      });
    }

    // Click & Vertical Drag-to-Pitch on SVG staff
    let dragState = null;
    if (sheetWrap) {
      sheetWrap.addEventListener('pointerdown', e => {
        const g = e.target && e.target.closest ? e.target.closest('.score-note') : null;
        if (!g) return;
        const idx = Number(g.dataset.sourceIdx);
        if (isNaN(idx) || idx < 0 || idx >= state.events.length) return;
        const ev = state.events[idx];
        if (!ev || ev.midi === null) return;
        dragState = { idx, startY: e.clientY, startMidi: ev.midi, moved: false, snapBefore: snapshotEvents() };
        try { sheetWrap.setPointerCapture(e.pointerId); } catch (_) {}
      });
      sheetWrap.addEventListener('pointermove', e => {
        if (!dragState) return;
        const dy = dragState.startY - e.clientY; // drag UP = higher pitch
        const steps = Math.round(dy / 6);
        if (Math.abs(dy) >= 5) dragState.moved = true;
        if (!dragState.moved) return;
        const nextMidi = Math.max(24, Math.min(108, dragState.startMidi + steps));
        const ev = state.events[dragState.idx];
        if (ev && ev.midi !== nextMidi) {
          ev.midi = nextMidi;
          state.selectedIdx = dragState.idx;
          renderScore();
          auditionMidi(ev.midi + state.transpose, 0.13);
        }
      });
      const finishDrag = () => {
        if (!dragState) return;
        if (dragState.moved && state.events[dragState.idx] && state.events[dragState.idx].midi !== dragState.startMidi) {
          undoStack.push(dragState.snapBefore);
          if (undoStack.length > 60) undoStack.shift();
          redoStack.length = 0;
          updateUndoBtns();
        }
        dragState = null;
      };
      sheetWrap.addEventListener('pointerup', finishDrag);
      sheetWrap.addEventListener('pointercancel', finishDrag);

      sheetWrap.addEventListener('click', e => {
        const g = e.target && e.target.closest ? e.target.closest('.score-ev') : null;
        if (!g) { state.selectedIdx = -1; renderScore(); return; }
        const idx = Number(g.dataset.sourceIdx);
        if (isNaN(idx) || idx < 0 || idx >= state.events.length) return;
        state.selectedIdx = idx;
        renderScore();
        const ev = state.events[idx];
        if (ev && ev.midi !== null) auditionMidi(ev.midi + state.transpose, 0.14);
      });
    }

    // Helper to apply note edit action with Undo support
    function applyNoteAction(act, payload) {
      if (act === 'undo') { undo(); return; }
      if (act === 'redo') { redo(); return; }
      if (act === 'toggle-piano') {
        if (pianoWrap) pianoWrap.hidden = !pianoWrap.hidden;
        return;
      }

      const idx = state.selectedIdx;
      const ev = state.events[idx];

      // Duration buttons work both on selected note AND as default entry duration
      if (act === 'set-base') {
        const b = Number(payload);
        if (!DURATION_BASES.includes(b)) return;
        state.defaultBase = b;
        if (ev) {
          pushUndo();
          ev.base = b;
          if (b === 1) ev.tuplet = 0;
          if (b === 64 && ev.dots === 2) ev.dots = 1;
          ev.beats = rhythmToBeats(ev.base, ev.dots, ev.tuplet);
        }
        renderScore();
        return;
      }
      if (act === 'dot-1' || act === 'dot-2') {
        const targetDot = act === 'dot-2' ? 2 : 1;
        if (!ev) {
          state.defaultDots = state.defaultDots === targetDot ? 0 : targetDot;
          updateNoteEditorBar();
          return;
        }
        pushUndo();
        ev.dots = ev.dots === targetDot ? 0 : (ev.base === 64 && targetDot === 2 ? 1 : targetDot);
        ev.beats = rhythmToBeats(ev.base, ev.dots, ev.tuplet);
        renderScore();
        return;
      }
      if (act === 'triplet') {
        if (!ev) {
          state.defaultTuplet = state.defaultTuplet === 3 ? 0 : 3;
          updateNoteEditorBar();
          return;
        }
        if (ev.base === 1) { setStatus('全音符不支持三连音，请先切换为二分或更短时值。', true); return; }
        pushUndo();
        ev.tuplet = ev.tuplet === 3 ? 0 : 3;
        ev.beats = rhythmToBeats(ev.base, ev.dots, ev.tuplet);
        renderScore();
        return;
      }
      if (act === 'insert-after' || act === 'insert-before') {
        pushUndo();
        const refMidi = (ev && ev.midi !== null) ? ev.midi : (69 - state.transpose);
        const fresh = normalizeEvent({
          midi: refMidi,
          base: ev ? ev.base : state.defaultBase,
          dots: ev ? ev.dots : state.defaultDots,
          tuplet: ev ? ev.tuplet : state.defaultTuplet
        });
        const insertAt = !ev ? state.events.length : (act === 'insert-before' ? idx : idx + 1);
        state.events.splice(insertAt, 0, fresh);
        state.selectedIdx = insertAt;
        renderScore();
        auditionMidi(fresh.midi + state.transpose, 0.14);
        return;
      }

      if (!ev) {
        setStatus('请先点击五线谱中的任意音符或休止符。', true);
        return;
      }

      pushUndo();
      if (act === 'pitch-up' && ev.midi !== null) { ev.midi = Math.min(108, ev.midi + 1); auditionMidi(ev.midi + state.transpose); }
      else if (act === 'pitch-down' && ev.midi !== null) { ev.midi = Math.max(24, ev.midi - 1); auditionMidi(ev.midi + state.transpose); }
      else if (act === 'oct-up' && ev.midi !== null) { ev.midi = Math.min(108, ev.midi + 12); auditionMidi(ev.midi + state.transpose); }
      else if (act === 'oct-down' && ev.midi !== null) { ev.midi = Math.max(24, ev.midi - 12); auditionMidi(ev.midi + state.transpose); }
      else if (act === 'dur-longer') {
        const bi = DURATION_BASES.indexOf(ev.base);
        if (bi > 0) ev.base = DURATION_BASES[bi - 1];
        if (ev.base === 1) ev.tuplet = 0;
        ev.beats = rhythmToBeats(ev.base, ev.dots, ev.tuplet);
      } else if (act === 'dur-shorter') {
        const bi = DURATION_BASES.indexOf(ev.base);
        if (bi >= 0 && bi < DURATION_BASES.length - 1) ev.base = DURATION_BASES[bi + 1];
        if (ev.base === 64 && ev.dots === 2) ev.dots = 1;
        ev.beats = rhythmToBeats(ev.base, ev.dots, ev.tuplet);
      } else if (act === 'toggle-rest') {
        ev.midi = ev.midi === null ? (69 - state.transpose) : null;
      } else if (act === 'toggle-tie') {
        ev.tie = !ev.tie;
      } else if (act === 'toggle-slur') {
        ev.slur = !ev.slur;
      } else if (act === 'set-dyn') {
        ev.dyn = ev.dyn === payload ? '' : payload;
        if (ev.dyn) ev.hairpin = '';
      } else if (act === 'set-hairpin') {
        ev.hairpin = ev.hairpin === payload ? '' : payload;
        if (ev.hairpin) ev.dyn = '';
      } else if (act === 'set-artic') {
        ev.artic = ev.artic === payload ? '' : payload;
      } else if (act === 'set-bow') {
        ev.bow = ev.bow === payload ? '' : payload;
      } else if (act === 'set-finger') {
        ev.finger = payload || '';
      } else if (act === 'split-half') {
        const bi = DURATION_BASES.indexOf(ev.base);
        if (bi >= 0 && bi < DURATION_BASES.length - 1) {
          const halfBase = DURATION_BASES[bi + 1];
          const firstHalf = normalizeEvent(Object.assign({}, ev, { base: halfBase, dots: ev.dots === 2 && halfBase === 64 ? 1 : ev.dots }));
          const secondHalf = normalizeEvent(Object.assign({}, ev, { base: halfBase, dots: firstHalf.dots, dyn: '', bow: '', finger: '' }));
          state.events.splice(idx, 1, firstHalf, secondHalf);
        }
      } else if (act === 'merge-next') {
        const nextEv = state.events[idx + 1];
        if (nextEv) {
          const combinedBeats = ev.beats + nextEv.beats;
          const inf = inferRhythmFromBeats(combinedBeats);
          ev.base = inf.base; ev.dots = inf.dots; ev.tuplet = inf.tuplet; ev.beats = inf.beats;
          state.events.splice(idx + 1, 1);
        }
      } else if (act === 'delete') {
        state.events.splice(idx, 1);
        state.selectedIdx = Math.min(idx, state.events.length - 1);
      }
      renderScore();
    }

    // Inline note editor toolbar click wiring
    if (noteEditorBar) {
      noteEditorBar.addEventListener('click', e => {
        const btn = e.target.closest('button');
        if (!btn) return;
        if (btn.dataset.base) { applyNoteAction('set-base', btn.dataset.base); return; }
        if (btn.dataset.dyn) { applyNoteAction('set-dyn', btn.dataset.dyn); return; }
        if (btn.dataset.hairpin) { applyNoteAction('set-hairpin', btn.dataset.hairpin); return; }
        if (btn.dataset.artic) { applyNoteAction('set-artic', btn.dataset.artic); return; }
        if (btn.dataset.bow) { applyNoteAction('set-bow', btn.dataset.bow); return; }
        if (btn.dataset.act) { applyNoteAction(btn.dataset.act); }
      });
    }
    if (fingerSelect) {
      fingerSelect.addEventListener('change', () => applyNoteAction('set-finger', fingerSelect.value));
    }

    // Mini piano interactions
    if (pianoOctDownBtn) pianoOctDownBtn.addEventListener('click', () => {
      state.pianoBaseOct = Math.max(2, state.pianoBaseOct - 1);
      renderPiano();
    });
    if (pianoOctUpBtn) pianoOctUpBtn.addEventListener('click', () => {
      state.pianoBaseOct = Math.min(5, state.pianoBaseOct + 1);
      renderPiano();
    });
    if (pianoKeysEl) {
      pianoKeysEl.addEventListener('click', e => {
        const btn = e.target.closest('button[data-midi]');
        if (!btn) return;
        const m = Number(btn.dataset.midi);
        auditionMidi(m, 0.16);
        const appendMode = pianoAppendCheck && pianoAppendCheck.checked;
        pushUndo();
        if (appendMode || state.selectedIdx < 0 || !state.events[state.selectedIdx]) {
          const fresh = normalizeEvent({
            midi: m - state.transpose,
            base: state.defaultBase,
            dots: state.defaultDots,
            tuplet: state.defaultTuplet
          });
          const insertAt = state.selectedIdx >= 0 ? state.selectedIdx + 1 : state.events.length;
          state.events.splice(insertAt, 0, fresh);
          state.selectedIdx = insertAt;
        } else {
          state.events[state.selectedIdx].midi = m - state.transpose;
        }
        renderScore();
      });
    }

    // New Blank Score, File Import, Draft Save/Load/Delete
    if (newBlankBtn) newBlankBtn.addEventListener('click', () => {
      stopAllPlayback();
      pushUndo();
      state.rawNotes = [];
      state.title = '未命名乐谱';
      state.bpm = 100;
      state.timeSig = '4/4';
      state.baseKeyId = 'C';
      state.keyId = 'C';
      state.transpose = 0;
      state.events = [
        normalizeEvent({ midi: 60, base: 4 }),
        normalizeEvent({ midi: 62, base: 4 }),
        normalizeEvent({ midi: 64, base: 4 }),
        normalizeEvent({ midi: 67, base: 4 })
      ];
      state.selectedIdx = 0;
      if (trimPanel) trimPanel.hidden = true;
      renderScore();
      setStatus('已新建空白草稿（C 大调 4/4），可拖拽改音、用键盘或钢琴键继续写谱。');
    });
    if (importScoreInput) importScoreInput.addEventListener('change', e => {
      if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
      e.target.value = '';
    });
    if (saveDraftBtn) saveDraftBtn.addEventListener('click', () => {
      const list = loadDrafts();
      const now = new Date();
      const savedAt = `${now.getMonth() + 1}/${now.getDate()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const entry = {
        title: state.title || '未命名乐谱',
        bpm: state.bpm,
        timeSig: state.timeSig,
        keyId: state.keyId,
        baseKeyId: state.baseKeyId,
        transpose: state.transpose,
        events: state.events.map(normalizeEvent),
        savedAt
      };
      const existIdx = list.findIndex(d => d.title === entry.title);
      if (existIdx >= 0) list[existIdx] = entry;
      else list.unshift(entry);
      saveDraftsList(list);
      refreshDraftSelect();
      setStatus(`已保存草稿「${entry.title}」到本地浏览器。`);
    });
    if (draftSelect) draftSelect.addEventListener('change', () => {
      const i = draftSelect.value;
      if (i === '') return;
      const list = loadDrafts();
      const d = list[Number(i)];
      if (!d) return;
      stopAllPlayback();
      pushUndo();
      state.rawNotes = [];
      state.title = d.title || '未命名乐谱';
      state.bpm = d.bpm || 100;
      state.timeSig = d.timeSig || '4/4';
      state.keyId = d.keyId || 'C';
      state.baseKeyId = d.baseKeyId || state.keyId;
      state.transpose = Number(d.transpose) || 0;
      state.events = (d.events || []).map(normalizeEvent);
      state.selectedIdx = state.events.length ? 0 : -1;
      if (trimPanel) trimPanel.hidden = true;
      renderScore();
      setStatus(`已载入草稿「${state.title}」。`);
    });
    if (deleteDraftBtn && draftSelect) deleteDraftBtn.addEventListener('click', () => {
      const i = draftSelect.value;
      if (i === '') { setStatus('请先在下拉框中选择要删除的草稿。', true); return; }
      const list = loadDrafts();
      const removed = list.splice(Number(i), 1)[0];
      saveDraftsList(list);
      refreshDraftSelect();
      if (removed) setStatus(`已删除本地草稿「${removed.title}」。`);
    });

    // Keyboard shortcuts (active when #view-score is visible & not typing in an input)
    document.addEventListener('keydown', e => {
      if (!e || typeof e.key !== 'string' || root.hidden) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
      const key = e.key;
      if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (key === ' ') {
        e.preventDefault();
        playScore(false);
      } else if (key === 'ArrowLeft' && state.events.length) {
        e.preventDefault();
        state.selectedIdx = state.selectedIdx <= 0 ? 0 : state.selectedIdx - 1;
        renderScore();
        const ev = state.events[state.selectedIdx];
        if (ev && ev.midi !== null) auditionMidi(ev.midi + state.transpose, 0.13);
      } else if (key === 'ArrowRight' && state.events.length) {
        e.preventDefault();
        state.selectedIdx = state.selectedIdx < 0 ? 0 : Math.min(state.events.length - 1, state.selectedIdx + 1);
        renderScore();
        const ev = state.events[state.selectedIdx];
        if (ev && ev.midi !== null) auditionMidi(ev.midi + state.transpose, 0.13);
      } else if (key === 'ArrowUp' && state.selectedIdx >= 0) {
        e.preventDefault();
        applyNoteAction(e.shiftKey ? 'oct-up' : 'pitch-up');
      } else if (key === 'ArrowDown' && state.selectedIdx >= 0) {
        e.preventDefault();
        applyNoteAction(e.shiftKey ? 'oct-down' : 'pitch-down');
      } else if (key === 'Delete' || key === 'Backspace') {
        if (state.selectedIdx >= 0) { e.preventDefault(); applyNoteAction('delete'); }
      } else if (key.toLowerCase() === 'r' && state.selectedIdx >= 0) {
        e.preventDefault(); applyNoteAction('toggle-rest');
      } else if (key === '.') {
        e.preventDefault();
        const curDots = state.selectedIdx >= 0 && state.events[state.selectedIdx] ? state.events[state.selectedIdx].dots : state.defaultDots;
        if (curDots === 0) applyNoteAction('dot-1');
        else if (curDots === 1) applyNoteAction('dot-2');
        else applyNoteAction('dot-2'); // toggles back to 0
      } else if (key.toLowerCase() === 't') {
        e.preventDefault(); applyNoteAction('triplet');
      } else if (key.toLowerCase() === 'l' && state.selectedIdx >= 0) {
        e.preventDefault(); applyNoteAction('toggle-tie');
      } else if (key.toLowerCase() === 'n') {
        e.preventDefault(); applyNoteAction('insert-after');
      } else if (/^[a-g]$/i.test(key) && state.selectedIdx >= 0) {
        const ev = state.events[state.selectedIdx];
        if (!ev) return;
        const pcMap = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
        const targetPc = pcMap[key.toLowerCase()];
        const ref = ev.midi !== null ? ev.midi + state.transpose : 69;
        // Pick nearest octave to current pitch
        let bestMidi = ref;
        let bestDist = 999;
        for (let oct = 2; oct <= 7; oct++) {
          const cand = (oct + 1) * 12 + targetPc;
          const dist = Math.abs(cand - ref);
          if (dist < bestDist) { bestDist = dist; bestMidi = cand; }
        }
        e.preventDefault();
        pushUndo();
        ev.midi = Math.max(24, Math.min(108, bestMidi - state.transpose));
        renderScore();
        auditionMidi(ev.midi + state.transpose, 0.14);
      }
    });

    if (notationApplyBtn && notationArea) {
      notationApplyBtn.addEventListener('click', () => {
        const parsed = parseNotationText(notationArea.value);
        if (!parsed.length) {
          setStatus('谱面文本格式有误，示例：D4/4 F#4/8. A4/16 | G4/8t A4/8t B4/8t C5/4@f!acc', true);
          return;
        }
        pushUndo();
        state.rawNotes = [];
        state.events = parsed;
        state.transpose = 0;
        state.baseKeyId = state.keyId;
        state.selectedIdx = -1;
        renderScore();
        setStatus(`已应用文本修改（共 ${parsed.length} 个音符/休止符）。`);
      });
    }

    if (playBtn) playBtn.addEventListener('click', () => playScore(false));
    if (playFromSelBtn) playFromSelBtn.addEventListener('click', () => playScore(true));
    if (stopBtn) stopBtn.addEventListener('click', stopAllPlayback);
    if (exportMidiBtn) exportMidiBtn.addEventListener('click', exportMidi);
    if (exportXmlBtn) exportXmlBtn.addEventListener('click', exportXml);
    if (exportSvgBtn) exportSvgBtn.addEventListener('click', exportSvg);
    if (printBtn) printBtn.addEventListener('click', () => window.print());

    // Pause audio / stop recording when navigating away from #/score or closing the page
    document.addEventListener('viewchange', e => {
      if (e && e.detail && e.detail.name === 'view-score') {
        renderScore();
        if (state.audioSamples) drawWaveform();
      } else {
        stopAllPlayback();
        stopRecording();
      }
    });
    const cleanupOnUnload = () => {
      try {
        dragState = null;
        stopAllPlayback();
        stopRecording();
        if (audioCtx && audioCtx.state !== 'closed' && typeof audioCtx.close === 'function') {
          audioCtx.close().catch(() => {});
        }
      } catch (_) {}
    };
    window.addEventListener('pagehide', cleanupOnUnload);
    window.addEventListener('beforeunload', cleanupOnUnload);

    // Load demo melody initially so the staff is immediately rich & interactive
    state.events = DEMO_MELODY.events.map(normalizeEvent);
    renderScore();

    // Expose API for automated tests & future backend integration
    window.__score = {
      TREBLE_MIN_MIDI,
      TICKS_PER_BEAT,
      DURATION_BASES,
      DYNAMICS,
      ARTICULATIONS,
      KEYS,
      SOURCE_PROFILES,
      normalizeEvent,
      rhythmToTicks,
      rhythmToBeats,
      resolvePlaybackEvents,
      detectPitchYIN,
      detectPitchCandidatesYIN,
      analyzeAudioSamples,
      extractMelodySkyline,
      normalizeAudio,
      resampleTo22050,
      quantizeNotes,
      buildMeasures,
      renderScoreSVG,
      exportMidiBytes,
      exportMusicXml,
      parseMusicXml,
      parseMidiBytes,
      parseNotationText,
      serializeNotation,
      midiToSpell,
      detectKey,
      undo,
      redo,
      getState: () => Object.assign({}, state, { events: state.events.map(e => Object.assign({}, e)) }),
      loadEvents: (events, meta) => {
        state.rawNotes = [];
        state.events = events.map(normalizeEvent);
        if (meta) {
          if (meta.bpm) state.bpm = meta.bpm;
          if (meta.timeSig) state.timeSig = meta.timeSig;
          if (meta.keyId && KEY_MAP[meta.keyId]) { state.keyId = meta.keyId; state.baseKeyId = meta.keyId; }
          if (meta.title) state.title = meta.title;
        }
        state.transpose = 0;
        state.selectedIdx = -1;
        renderScore();
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI);
  } else {
    initUI();
  }
})();
