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
  const VALID_DURS = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];
  const JIANPU_SHARP = ['1', '♯1', '2', '♯2', '3', '4', '♯4', '5', '♯5', '6', '♭7', '7'];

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
    const parts = t.split('/');
    const pitchPart = parts[0];
    const durCode = parts[1] || '4';
    let beats = 1;
    if (durCode === '1') beats = 4;
    else if (durCode === '2.') beats = 3;
    else if (durCode === '2') beats = 2;
    else if (durCode === '4.') beats = 1.5;
    else if (durCode === '4') beats = 1;
    else if (durCode === '8.') beats = 0.75;
    else if (durCode === '8') beats = 0.5;
    else if (durCode === '16') beats = 0.25;
    else {
      const n = Number(durCode);
      if (n > 0) beats = Math.max(0.25, Math.min(4, Math.round((4 / n) * 4) / 4));
    }
    if (/^r$/i.test(pitchPart)) return { midi: null, beats };
    const m = /^([A-Ga-g])([#♯b♭]?)(-?\d)$/.exec(pitchPart);
    if (!m) return null;
    const basePc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
    const acc = (m[2] === '#' || m[2] === '♯') ? 1 : (m[2] === 'b' || m[2] === '♭') ? -1 : 0;
    const oct = parseInt(m[3], 10);
    const midi = (oct + 1) * 12 + basePc + acc;
    if (midi < 24 || midi > 108) return null;
    return { midi, beats };
  }
  function beatsToCode(beats) {
    if (beats >= 3.75) return '1';
    if (beats >= 2.75) return '2.';
    if (beats >= 1.75) return '2';
    if (beats >= 1.25) return '4.';
    if (beats >= 0.875) return '4';
    if (beats >= 0.625) return '8.';
    if (beats >= 0.375) return '8';
    return '16';
  }
  function serializeNotation(events, timeSigId, preferFlats) {
    const ts = TIME_SIGS[timeSigId] || TIME_SIGS['4/4'];
    const barBeats = ts.beats;
    const bars = [];
    let cur = [];
    let acc = 0;
    events.forEach(ev => {
      const label = ev.midi === null ? 'R' : midiToSpell(ev.midi, preferFlats).ascii;
      cur.push(label + '/' + beatsToCode(ev.beats));
      acc += ev.beats;
      if (acc >= barBeats - 0.001) {
        bars.push(cur.join(' '));
        cur = [];
        acc = 0;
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

  function buildMeasures(events, timeSigId, transposeSemitones) {
    const ts = TIME_SIGS[timeSigId] || TIME_SIGS['4/4'];
    const barBeats = ts.beats;
    const shift = Number(transposeSemitones) || 0;
    const measures = [];
    let curBar = [];
    let pos = 0;

    function pushBar() {
      if (pos < barBeats - 0.001 && curBar.length) {
        decomposeBeats(barBeats - pos).forEach(b => curBar.push({ midi: null, beats: b, sourceIdx: -1, tiePrev: false, tieNext: false }));
      }
      if (curBar.length) measures.push(curBar);
      curBar = [];
      pos = 0;
    }

    events.forEach((ev, idx) => {
      let rem = Math.round(ev.beats * 4) / 4;
      const midi = ev.midi === null ? null : Math.max(24, Math.min(108, ev.midi + shift));
      let isFirstChunk = true;
      while (rem >= 0.249) {
        const space = Math.round((barBeats - pos) * 4) / 4;
        if (space <= 0.001) { pushBar(); continue; }
        const take = Math.min(rem, space);
        const parts = decomposeBeats(take);
        parts.forEach((b, pIdx) => {
          const isLastOfEvent = (take >= rem - 0.001) && (pIdx === parts.length - 1);
          curBar.push({
            midi,
            beats: b,
            sourceIdx: idx,
            tiePrev: midi !== null && !isFirstChunk,
            tieNext: midi !== null && !isLastOfEvent
          });
          isFirstChunk = false;
          pos = Math.round((pos + b) * 4) / 4;
        });
        rem = Math.round((rem - take) * 4) / 4;
        if (pos >= barBeats - 0.001) pushBar();
      }
    });
    if (curBar.length) pushBar();
    return measures;
  }

  /* ---------------- Pure-JS SVG Treble-Clef Renderer ---------------- */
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
    const systemH = 148;
    const topPad = 48;
    const keyAlter = keyAlterations(keyObj);

    const systems = [];
    for (let i = 0; i < measures.length; i += barsPerLine) systems.push(measures.slice(i, i + barsPerLine));
    const totalH = Math.max(180, topPad + systems.length * systemH + 24);
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${totalH}" class="score-svg" role="img" aria-label="高音五线谱">`);

    // Subtle print/title watermark inside SVG when exported standalone
    if (opts.exportTitle) {
      out.push(`<text x="${width / 2}" y="26" text-anchor="middle" class="svg-title">${escXml(opts.exportTitle)}</text>`);
    }

    const yForStep = (staffTop, step) => staffTop + (38 - step) * (lineGap / 2);

    systems.forEach((sysBars, sysIdx) => {
      const staffTop = topPad + sysIdx * systemH;
      const xStart = marginX;
      const xEnd = width - marginX;

      // 5 staff lines
      for (let l = 0; l < 5; l++) {
        const y = staffTop + l * lineGap;
        out.push(`<line x1="${xStart}" y1="${y}" x2="${xEnd}" y2="${y}" class="staff-line" />`);
      }
      // Left barline
      out.push(`<line x1="${xStart}" y1="${staffTop}" x2="${xStart}" y2="${staffTop + staffH}" class="bar-line" />`);

      // Measure number at start of line
      const firstBarNum = sysIdx * barsPerLine + 1;
      out.push(`<text x="${xStart}" y="${staffTop - 10}" class="bar-num">${firstBarNum}</text>`);

      // Treble clef
      out.push(`<g transform="translate(${xStart + 4}, ${staffTop + 1}) scale(1.06)"><path d="${TREBLE_CLEF_PATH}" class="clef-path" /></g>`);

      let cursorX = xStart + 42;

      // Key signature
      const sigCount = Math.abs(keyObj.fifths);
      const isSharpKey = keyObj.fifths > 0;
      for (let k = 0; k < sigCount; k++) {
        const step = isSharpKey ? SHARP_TREBLE_STEPS[k] : FLAT_TREBLE_STEPS[k];
        const ky = yForStep(staffTop, step) + 4;
        out.push(`<text x="${cursorX}" y="${ky}" class="key-acc">${isSharpKey ? '♯' : '♭'}</text>`);
        cursorX += 11;
      }
      if (sigCount > 0) cursorX += 6;

      // Time signature on first system only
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

      sysBars.forEach((bar, bIdx) => {
        const bx = cursorX + bIdx * barW;
        const bxEnd = bx + barW;
        const isLastOverall = (sysIdx * barsPerLine + bIdx) === measures.length - 1;
        const activeAcc = new Map();

        // Compute horizontal slot positions proportional to sqrt(beats) for pleasing spacing
        const weights = bar.map(ev => Math.sqrt(Math.max(0.25, ev.beats)));
        const sumW = weights.reduce((a, b) => a + b, 0) || 1;
        const padLeft = 18;
        const padRight = 14;
        const usable = Math.max(30, barW - padLeft - padRight);
        let accW = 0;

        // Precompute x, y, beatPos, and beat-grouped beams for consecutive 1/8 & 1/16 notes
        const slots = [];
        let beatCursor = 0;
        bar.forEach((ev, eIdx) => {
          const nx = bx + padLeft + (accW / sumW) * usable;
          accW += weights[eIdx];
          const sp = ev.midi === null ? null : midiToSpell(ev.midi, keyObj.flats);
          const ny = sp ? yForStep(staffTop, sp.step) : staffTop + 20;
          slots.push({ ev, eIdx, nx, ny, sp, beatStart: beatCursor, beatGroup: Math.floor(beatCursor + 0.001) });
          beatCursor += ev.beats;
        });

        // Build beam groups (2+ consecutive beamable notes <= 0.5 beats within the same beat)
        const beamOfSlot = new Map();
        const beamGroups = [];
        let run = [];
        function flushBeamRun() {
          if (run.length >= 2) {
            const avgStep = run.reduce((s, sl) => s + sl.sp.step, 0) / run.length;
            const stemUp = avgStep < 34;
            const first = run[0];
            const last = run[run.length - 1];
            const rawY1 = stemUp ? first.ny - 30 : first.ny + 30;
            const rawY2 = stemUp ? last.ny - 30 : last.ny + 30;
            // Clamp slope for clean engraving and ensure every stem has >= 22px clearance
            let y1 = rawY1, y2 = rawY2;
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
                const need = (sl.ny - 22) - by;
                if (need < adjust) adjust = need;
              } else {
                const need = (sl.ny + 22) - by;
                if (need > adjust) adjust = need;
              }
            });
            y1 += adjust;
            y2 += adjust;
            const grp = { slots: run.slice(), stemUp, y1, y2, firstX: first.nx + (stemUp ? 5.2 : -5.2), lastX: last.nx + (stemUp ? 5.2 : -5.2) };
            beamGroups.push(grp);
            run.forEach(sl => beamOfSlot.set(sl.eIdx, grp));
          }
          run = [];
        }
        slots.forEach(sl => {
          const beamable = sl.ev.midi !== null && sl.ev.beats <= 0.55;
          if (!beamable) { flushBeamRun(); return; }
          if (run.length && run[0].beatGroup !== sl.beatGroup) flushBeamRun();
          run.push(sl);
        });
        flushBeamRun();

        slots.forEach(sl => {
          const { ev, eIdx, nx, ny, sp } = sl;
          const isSelected = ev.sourceIdx >= 0 && ev.sourceIdx === selectedSourceIdx;
          const isActive = ev.sourceIdx >= 0 && ev.sourceIdx === activeSourceIdx;
          const cls = ['score-ev'];
          if (isSelected) cls.push('is-selected');
          if (isActive) cls.push('is-active');

          if (ev.midi === null) {
            // Render rest
            const ry = staffTop + 20;
            out.push(`<g class="${cls.join(' ')} score-rest" data-source-idx="${ev.sourceIdx}">`);
            if (ev.beats >= 3.5) {
              out.push(`<rect x="${nx - 5}" y="${staffTop + 10}" width="10" height="4.5" class="rest-fill" />`);
            } else if (ev.beats >= 1.75) {
              out.push(`<rect x="${nx - 5}" y="${staffTop + 15.5}" width="10" height="4.5" class="rest-fill" />`);
            } else if (ev.beats >= 0.875) {
              out.push(`<path d="M ${nx - 2} ${ry - 11} L ${nx + 3} ${ry - 4} L ${nx - 2} ${ry + 2} C ${nx + 3} ${ry + 5} ${nx + 3} ${ry + 9} ${nx - 1} ${ry + 11}" class="rest-stroke" fill="none" />`);
            } else if (ev.beats >= 0.375) {
              out.push(`<circle cx="${nx - 1.5}" cy="${ry - 3}" r="2.2" class="rest-fill" /><path d="M ${nx - 1} ${ry - 2} Q ${nx + 4} ${ry - 3} ${nx + 3} ${ry - 6} L ${nx - 2} ${ry + 9}" class="rest-stroke" fill="none" />`);
            } else {
              out.push(`<circle cx="${nx - 1.5}" cy="${ry - 6}" r="2" class="rest-fill" /><circle cx="${nx - 3}" cy="${ry + 1}" r="2" class="rest-fill" /><path d="M ${nx + 3} ${ry - 8} L ${nx - 3} ${ry + 11}" class="rest-stroke" fill="none" />`);
            }
            if (ev.beats === 3 || ev.beats === 1.5 || ev.beats === 0.75) {
              out.push(`<circle cx="${nx + 9}" cy="${ry - 5}" r="1.8" class="note-dot" />`);
            }
            out.push('</g>');
            return;
          }

          const outOfRange = ev.midi < TREBLE_MIN_MIDI;
          if (outOfRange) cls.push('is-oor');

          // Accidental check
          const expected = activeAcc.has(sp.step) ? activeAcc.get(sp.step) : keyAlter[sp.letterIdx];
          let accChar = '';
          if (sp.acc !== expected) {
            accChar = sp.acc === 1 ? '♯' : sp.acc === -1 ? '♭' : '♮';
            activeAcc.set(sp.step, sp.acc);
          }

          out.push(`<g class="${cls.join(' ')} score-note" data-source-idx="${ev.sourceIdx}" data-midi="${ev.midi}" tabindex="0" role="button" aria-label="${sp.name} ${ev.beats} 拍">`);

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

          // Accidental symbol
          if (accChar) {
            out.push(`<text x="${nx - 15}" y="${ny + 4.5}" class="note-acc">${accChar}</text>`);
          }

          // Notehead
          const hollow = ev.beats >= 1.75;
          out.push(`<ellipse cx="${nx}" cy="${ny}" rx="5.8" ry="4.1" transform="rotate(-22 ${nx} ${ny})" class="${hollow ? 'note-head-hollow' : 'note-head'}" />`);

          // Augmentation dot
          const dotted = ev.beats === 3 || ev.beats === 1.5 || ev.beats === 0.75;
          if (dotted) {
            const dotY = (sp.step % 2 === 0) ? ny - 3.5 : ny;
            out.push(`<circle cx="${nx + 9.5}" cy="${dotY}" r="1.8" class="note-dot" />`);
          }

          // Stem + flags (or beamed stem)
          const bGrp = beamOfSlot.get(eIdx);
          if (ev.beats < 3.75) {
            const stemUp = bGrp ? bGrp.stemUp : (sp.step < 34);
            const sx = stemUp ? nx + 5.2 : nx - 5.2;
            const sy1 = ny;
            let sy2 = stemUp ? ny - 30 : ny + 30;
            if (bGrp) {
              const spanX = Math.max(1, bGrp.lastX - bGrp.firstX);
              const t = (sx - bGrp.firstX) / spanX;
              sy2 = bGrp.y1 + t * (bGrp.y2 - bGrp.y1);
            }
            out.push(`<line x1="${sx}" y1="${sy1}" x2="${sx}" y2="${sy2}" class="note-stem" />`);

            // Flags only when NOT in a beam group
            if (!bGrp) {
              const flags = ev.beats <= 0.3 ? 2 : (ev.beats <= 0.8 ? 1 : 0);
              for (let fl = 0; fl < flags; fl++) {
                const fy = stemUp ? sy2 + fl * 6 : sy2 - fl * 6;
                if (stemUp) {
                  out.push(`<path d="M ${sx} ${fy} C ${sx + 7} ${fy + 4} ${sx + 9} ${fy + 11} ${sx + 5} ${fy + 16}" class="note-flag" fill="none" />`);
                } else {
                  out.push(`<path d="M ${sx} ${fy} C ${sx + 7} ${fy - 4} ${sx + 9} ${fy - 11} ${sx + 5} ${fy - 16}" class="note-flag" fill="none" />`);
                }
              }
            }
          }

          // Tie arc to next note
          if (ev.tieNext) {
            const tieSpan = Math.min(34, (weights[eIdx] / sumW) * usable * 0.88);
            const curveDir = sp.step < 34 ? 1 : -1;
            const ty = ny + curveDir * 7;
            out.push(`<path d="M ${nx + 5} ${ty} Q ${nx + 5 + tieSpan / 2} ${ty + curveDir * 8} ${nx + 5 + tieSpan} ${ty}" class="note-tie" fill="none" />`);
          }

          // Optional helper label below staff (Note name or Jianpu)
          if (labelMode !== 'none') {
            const lbl = labelMode === 'jianpu' ? jianpuLabel(ev.midi, keyObj) : sp.name;
            const ly = Math.max(staffTop + staffH + 22, ny + 18);
            out.push(`<text x="${nx}" y="${ly}" text-anchor="middle" class="note-label">${lbl}</text>`);
          }

          // Invisible wider click target
          out.push(`<rect x="${nx - 10}" y="${ny - 16}" width="20" height="32" fill="transparent" />`);
          out.push('</g>');
        });

        // Draw beam bars connecting beamed 1/8 & 1/16 groups
        beamGroups.forEach(grp => {
          out.push(`<line x1="${grp.firstX}" y1="${grp.y1}" x2="${grp.lastX}" y2="${grp.y2}" class="score-beam" />`);
          // Secondary beam for consecutive 1/16 notes
          const dir = grp.stemUp ? 5.5 : -5.5;
          const spanX = Math.max(1, grp.lastX - grp.firstX);
          for (let i = 0; i < grp.slots.length; i++) {
            const cur = grp.slots[i];
            if (cur.ev.beats > 0.3) continue;
            const next = grp.slots[i + 1];
            const sx1 = cur.nx + (grp.stemUp ? 5.2 : -5.2);
            const t1 = (sx1 - grp.firstX) / spanX;
            const by1 = grp.y1 + t1 * (grp.y2 - grp.y1) + dir;
            if (next && next.ev.beats <= 0.3) {
              const sx2 = next.nx + (grp.stemUp ? 5.2 : -5.2);
              const t2 = (sx2 - grp.firstX) / spanX;
              const by2 = grp.y1 + t2 * (grp.y2 - grp.y1) + dir;
              out.push(`<line x1="${sx1}" y1="${by1}" x2="${sx2}" y2="${by2}" class="score-beam" />`);
            } else if (i === 0 || grp.slots[i - 1].ev.beats > 0.3) {
              // Short stub beamlet for lone sixteenth inside an eighth group
              const stub = (i === grp.slots.length - 1 ? -9 : 9);
              out.push(`<line x1="${sx1}" y1="${by1}" x2="${sx1 + stub}" y2="${by1}" class="score-beam" />`);
            }
          }
        });

        // Barline at end of measure
        if (isLastOverall) {
          out.push(`<line x1="${bxEnd - 4}" y1="${staffTop}" x2="${bxEnd - 4}" y2="${staffTop + staffH}" class="bar-line" />`);
          out.push(`<line x1="${bxEnd}" y1="${staffTop}" x2="${bxEnd}" y2="${staffTop + staffH}" class="bar-line-final" />`);
        } else {
          out.push(`<line x1="${bxEnd}" y1="${staffTop}" x2="${bxEnd}" y2="${staffTop + staffH}" class="bar-line" />`);
        }
      });
    });

    out.push('</svg>');
    return out.join('');
  }

  /* ---------------- Standard MIDI File (SMF Type 0) Exporter ---------------- */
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

    // Tempo meta event
    track.push(0x00, 0xff, 0x51, 0x03, (mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff);
    // Program change channel 0 -> 0 (Acoustic Grand Piano, universal default)
    track.push(0x00, 0xc0, 0);

    let pendingDelta = 0;
    events.forEach(ev => {
      const ticks = Math.max(1, Math.round(ev.beats * tpq));
      if (ev.midi === null) {
        pendingDelta += ticks;
        return;
      }
      const note = Math.max(24, Math.min(108, Math.round(ev.midi + shift)));
      const durTicks = Math.max(1, Math.round(ticks * 0.92));
      const gapTicks = ticks - durTicks;
      track.push(...encodeVarLen(pendingDelta), 0x90, note, 92);
      track.push(...encodeVarLen(durTicks), 0x80, note, 0);
      pendingDelta = gapTicks;
    });
    // End of track
    track.push(...encodeVarLen(pendingDelta), 0xff, 0x2f, 0x00);

    const header = [
      0x4d, 0x54, 0x68, 0x64, // MThd
      0x00, 0x00, 0x00, 0x06, // length 6
      0x00, 0x00,             // format 0
      0x00, 0x01,             // 1 track
      (tpq >> 8) & 0xff, tpq & 0xff
    ];
    const len = track.length;
    const trkHeader = [
      0x4d, 0x54, 0x72, 0x6b, // MTrk
      (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff
    ];
    return new Uint8Array([...header, ...trkHeader, ...track]);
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

    const playBtn = el('score-play-btn');
    const stopBtn = el('score-stop-btn');
    const speedSelect = el('score-speed');
    const exportMidiBtn = el('score-export-midi');
    const exportSvgBtn = el('score-export-svg');
    const printBtn = el('score-print-btn');

    const notationArea = el('score-notation-text');
    const notationApplyBtn = el('score-notation-apply');
    const statusBar = el('score-status');

    // Workbench State
    const state = {
      audioSamples: null,   // Float32Array mono
      sampleRate: 44100,
      durationSec: 0,
      trimStart: 0,
      trimEnd: 0,
      rawNotes: [],         // raw analyzed notes { midi, startSec, durationSec }
      contour: [],          // detected pitch contour [{ t, midi }]
      events: [],           // editable timeline { midi, beats }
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
      isRecording: false,
      isPlayingScore: false,
      isPlayingOrig: false
    };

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

    /* ---- Synth tone (warm bowed string feel) ---- */
    function playViolinTone(midi, startTime, durationSec, ctx, gainScale) {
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
      osc2.detune.setValueAtTime(4, startTime); // slight warmth

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(4800, freq * 4.5), startTime);
      filter.Q.setValueAtTime(1.2, startTime);

      const peak = (gainScale || 0.16);
      const atk = Math.min(0.055, durationSec * 0.22);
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
      if (!ev) {
        noteEditorBar.hidden = true;
        return;
      }
      noteEditorBar.hidden = false;
      const keyObj = KEY_MAP[state.keyId] || KEY_MAP.C;
      const label = ev.midi === null
        ? `休止符 · ${ev.beats} 拍`
        : `${midiToSpell(ev.midi + state.transpose, keyObj.flats).name} · ${ev.beats} 拍`;
      if (noteEditorLabel) noteEditorLabel.textContent = `已选音符 #${state.selectedIdx + 1}：${label}`;
    }

    function renderScore() {
      const keyObj = KEY_MAP[state.keyId] || KEY_MAP.C;
      const measures = buildMeasures(state.events, state.timeSig, state.transpose);
      const barsPerLine = (window.innerWidth && window.innerWidth < 680) ? 2 : 4;
      if (sheetWrap) {
        if (!measures.length) {
          sheetWrap.innerHTML = '<div class="score-empty"><p>还没有音符。点击「录制旋律」、上传音频，或点击「加载示例」开始。</p></div>';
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
        sheetMeta.textContent = `${keyObj.label} · ${state.timeSig} · ♩= ${state.bpm}${shiftText} · 共 ${measures.length} 小节`;
      }
      if (notationArea) {
        const shiftedEvents = state.events.map(e => ({ midi: e.midi === null ? null : e.midi + state.transpose, beats: e.beats }));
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

    /* ---- Upload / Decode ---- */
    async function handleFile(file) {
      if (!file) return;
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
        setStatus('音频解码失败，请确认文件为常见音频格式（MP3 / WAV / M4A / OGG）。', true);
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

    /* ---- Score & Original Audio Playback ---- */
    function playScore() {
      if (state.isPlayingScore) { stopAllPlayback(); return; }
      if (!state.events.length) return;
      stopAllPlayback();
      pauseSitePlayer();
      const ctx = getAudioCtx();
      if (!ctx) return;

      const speed = speedSelect ? Number(speedSelect.value) || 1 : 1;
      const beatSec = (60 / state.bpm) / speed;
      const startCtxTime = ctx.currentTime + 0.08;
      let offsetSec = 0;
      state.isPlayingScore = true;
      if (playBtn) playBtn.textContent = '❚❚ 暂停试听';

      state.events.forEach((ev, idx) => {
        const durSec = Math.max(0.08, ev.beats * beatSec);
        if (ev.midi !== null) {
          playViolinTone(ev.midi + state.transpose, startCtxTime + offsetSec, durSec * 0.94, ctx);
        }
        const delayMs = Math.max(0, Math.round((offsetSec + 0.06) * 1000));
        playbackTimers.push(setTimeout(() => {
          state.activeIdx = idx;
          highlightActiveNote(idx);
        }, delayMs));
        offsetSec += durSec;
      });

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
        .clef-path, .note-head, .note-dot, .rest-fill, .key-acc, .time-sig, .note-acc { fill: #111; }
        .note-head-hollow { fill: #fff; stroke: #111; stroke-width: 1.7; }
        .note-stem, .note-flag, .ledger-line, .rest-stroke, .note-tie { stroke: #111; stroke-width: 1.4; stroke-linecap: round; }
        .score-beam { stroke: #111; stroke-width: 4; stroke-linecap: butt; }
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

    // Click note on SVG staff to select & audition
    if (sheetWrap) {
      sheetWrap.addEventListener('click', e => {
        const g = e.target.closest('.score-ev');
        if (!g) { state.selectedIdx = -1; renderScore(); return; }
        const idx = Number(g.dataset.sourceIdx);
        if (isNaN(idx) || idx < 0 || idx >= state.events.length) return;
        state.selectedIdx = idx;
        renderScore();
        const ev = state.events[idx];
        if (ev && ev.midi !== null) {
          const ctx = getAudioCtx();
          if (ctx) playViolinTone(ev.midi + state.transpose, ctx.currentTime + 0.01, 0.35, ctx, 0.14);
        }
      });
    }

    // Inline note editor actions
    if (noteEditorBar) {
      noteEditorBar.addEventListener('click', e => {
        const btn = e.target.closest('button[data-act]');
        if (!btn) return;
        const idx = state.selectedIdx;
        const ev = state.events[idx];
        if (!ev) return;
        const act = btn.dataset.act;
        if (act === 'pitch-up' && ev.midi !== null) ev.midi = Math.min(108, ev.midi + 1);
        else if (act === 'pitch-down' && ev.midi !== null) ev.midi = Math.max(24, ev.midi - 1);
        else if (act === 'oct-up' && ev.midi !== null) ev.midi = Math.min(108, ev.midi + 12);
        else if (act === 'oct-down' && ev.midi !== null) ev.midi = Math.max(24, ev.midi - 12);
        else if (act === 'dur-longer') {
          const curIdx = VALID_DURS.indexOf(ev.beats);
          if (curIdx > 0) ev.beats = VALID_DURS[curIdx - 1];
          else ev.beats = Math.min(4, ev.beats * 2);
        } else if (act === 'dur-shorter') {
          const curIdx = VALID_DURS.indexOf(ev.beats);
          if (curIdx >= 0 && curIdx < VALID_DURS.length - 1) ev.beats = VALID_DURS[curIdx + 1];
          else ev.beats = Math.max(0.25, ev.beats / 2);
        } else if (act === 'toggle-rest') {
          ev.midi = ev.midi === null ? (69 - state.transpose) : null;
        } else if (act === 'delete') {
          state.events.splice(idx, 1);
          state.selectedIdx = -1;
        }
        renderScore();
      });
    }

    if (notationApplyBtn && notationArea) {
      notationApplyBtn.addEventListener('click', () => {
        const parsed = parseNotationText(notationArea.value);
        if (!parsed.length) {
          setStatus('谱面文本格式有误，示例：D4/4 F#4/4 A4/2 | R/4 G4/8 A4/8', true);
          return;
        }
        state.rawNotes = [];
        state.events = parsed;
        state.transpose = 0;
        state.baseKeyId = state.keyId;
        state.selectedIdx = -1;
        renderScore();
        setStatus(`已应用文本修改（共 ${parsed.length} 个音符/休止符）。`);
      });
    }

    if (playBtn) playBtn.addEventListener('click', playScore);
    if (stopBtn) stopBtn.addEventListener('click', stopAllPlayback);
    if (exportMidiBtn) exportMidiBtn.addEventListener('click', exportMidi);
    if (exportSvgBtn) exportSvgBtn.addEventListener('click', exportSvg);
    if (printBtn) printBtn.addEventListener('click', () => window.print());

    // Pause audio / stop recording when navigating away from #/score
    document.addEventListener('viewchange', e => {
      if (e && e.detail && e.detail.name === 'view-score') {
        renderScore();
        if (state.audioSamples) drawWaveform();
      } else {
        stopAllPlayback();
        stopRecording();
      }
    });

    // Load demo melody initially so the staff is immediately rich & interactive
    state.events = DEMO_MELODY.events.map(e => Object.assign({}, e));
    renderScore();

    // Expose API for automated tests & future backend integration
    window.__score = {
      TREBLE_MIN_MIDI,
      KEYS,
      SOURCE_PROFILES,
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
      parseNotationText,
      serializeNotation,
      midiToSpell,
      detectKey,
      getState: () => Object.assign({}, state, { events: state.events.map(e => Object.assign({}, e)) }),
      loadEvents: (events, meta) => {
        state.rawNotes = [];
        state.events = events.map(e => Object.assign({}, e));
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
