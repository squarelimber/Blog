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

  /* ---------------- DSP: Downsample + YIN Pitch Detection ---------------- */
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

  function detectPitchYIN(frame, sampleRate, opts) {
    opts = opts || {};
    const minFreq = opts.minFreq || 80;    // E2 (covers male humming)
    const maxFreq = opts.maxFreq || 2100;  // ~C7 (covers high treble register)
    const threshold = opts.threshold || 0.18;
    const half = Math.floor(frame.length / 2);
    const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
    const maxLag = Math.min(half - 1, Math.ceil(sampleRate / minFreq));
    if (maxLag <= minLag) return null;

    // Difference function d(tau)
    const diff = new Float32Array(maxLag + 1);
    for (let tau = minLag; tau <= maxLag; tau++) {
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
    // Include lags 1..minLag-1 in running sum for accurate normalization
    for (let tau = 1; tau < minLag; tau++) {
      let sum = 0;
      for (let i = 0; i < half; i++) {
        const d = frame[i] - frame[i + tau];
        sum += d * d;
      }
      running += sum;
      cmnd[tau] = 1;
    }
    let globalMinTau = minLag;
    let globalMinVal = Infinity;
    for (let tau = minLag; tau <= maxLag; tau++) {
      running += diff[tau];
      const val = running > 0 ? (diff[tau] * tau) / running : 1;
      cmnd[tau] = val;
      if (val < globalMinVal) { globalMinVal = val; globalMinTau = tau; }
    }
    let bestTau = -1;
    for (let tau = minLag; tau <= maxLag; tau++) {
      if (cmnd[tau] < threshold) {
        while (tau + 1 <= maxLag && cmnd[tau + 1] < cmnd[tau]) tau++;
        bestTau = tau;
        break;
      }
    }
    if (bestTau === -1) {
      if (globalMinVal < threshold * 1.35) bestTau = globalMinTau;
      else return null;
    }

    // Parabolic interpolation around bestTau
    let refined = bestTau;
    if (bestTau > minLag && bestTau < maxLag) {
      const s0 = cmnd[bestTau - 1];
      const s1 = cmnd[bestTau];
      const s2 = cmnd[bestTau + 1];
      const denom = 2 * (2 * s1 - s2 - s0);
      if (Math.abs(denom) > 1e-9) refined = bestTau + (s2 - s0) / denom;
    }
    const freq = sampleRate / refined;
    if (!isFinite(freq) || freq < minFreq || freq > maxFreq) return null;
    return { freq, clarity: Math.max(0, 1 - cmnd[bestTau]) };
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
    for (let i = 1; i < rawNotes.length; i++) {
      const ioi = rawNotes[i].startSec - rawNotes[i - 1].startSec;
      if (ioi < 0.12 || ioi > 2.0) continue;
      for (let bpm = 60; bpm <= 160; bpm += 2) {
        const beatSec = 60 / bpm;
        const ratio = ioi / beatSec;
        // Prefer ratios near 0.5, 1, 1.5, 2
        const nearest = Math.round(ratio * 2) / 2;
        if (nearest >= 0.5 && nearest <= 2.5) {
          const err = Math.abs(ratio - nearest);
          if (err < 0.12) scores.set(bpm, scores.get(bpm) + (1 - err / 0.12));
        }
      }
    }
    let bestBpm = 100;
    let bestScore = -1;
    scores.forEach((sc, bpm) => {
      // Mild bias toward 80-130 BPM
      const prior = 1 - Math.abs(bpm - 104) / 260;
      const total = sc * prior;
      if (total > bestScore) { bestScore = total; bestBpm = bpm; }
    });
    return bestBpm;
  }

  function analyzeAudioSamples(rawSamples, inSampleRate, opts) {
    opts = opts || {};
    const ds = downsample(rawSamples, inSampleRate, 22050);
    const samples = ds.samples;
    const sr = ds.sampleRate;
    const frameSize = 2048;
    const hopSize = 256;
    const hopSec = hopSize / sr;
    const sensitivity = opts.sensitivity !== undefined ? Number(opts.sensitivity) : 0.55; // 0..1
    const yinThreshold = 0.12 + sensitivity * 0.14; // 0.12..0.26
    const minNoteSec = (opts.minNoteMs || 75) / 1000;

    if (samples.length < frameSize) return { notes: [], bpm: 100, key: KEY_MAP.C };

    const numFrames = Math.floor((samples.length - frameSize) / hopSize) + 1;
    const rmsArr = new Float32Array(numFrames);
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
    }
    if (peakRms < 0.002) return { notes: [], bpm: 100, key: KEY_MAP.C };

    const rmsFloor = Math.max(0.005, peakRms * (0.14 - sensitivity * 0.10));
    const midiFrames = new Array(numFrames).fill(null);
    const frameBuf = new Float32Array(frameSize);

    for (let f = 0; f < numFrames; f++) {
      if (rmsArr[f] < rmsFloor) continue;
      const off = f * hopSize;
      for (let i = 0; i < frameSize; i++) frameBuf[i] = samples[off + i];
      const res = detectPitchYIN(frameBuf, sr, { threshold: yinThreshold });
      if (res && res.clarity > 0.65) midiFrames[f] = freqToMidiFloat(res.freq);
    }

    // 5-frame median smoothing to suppress vibrato & single-frame glitches
    const smoothed = new Array(numFrames).fill(null);
    for (let f = 0; f < numFrames; f++) {
      if (midiFrames[f] === null) continue;
      const win = [];
      for (let k = Math.max(0, f - 2); k <= Math.min(numFrames - 1, f + 2); k++) {
        if (midiFrames[k] !== null) win.push(midiFrames[k]);
      }
      if (win.length >= 2) smoothed[f] = medianOf(win);
    }

    // Onset flags (energy re-articulation for repeated same-pitch notes)
    const onsets = new Uint8Array(numFrames);
    for (let f = 3; f < numFrames; f++) {
      const prev = Math.min(rmsArr[f - 2], rmsArr[f - 3]);
      if (rmsArr[f] > rmsFloor * 1.4 && prev > 0 && rmsArr[f] / prev > 1.55 && rmsArr[f] > rmsArr[f - 1]) {
        onsets[f] = 1;
      }
    }

    // Segment frames into discrete notes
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
        const pitchChanged = Math.abs(p - curMed) > 0.55;
        const rearticulated = onsets[f] === 1 && (f - segStart) * hopSec >= minNoteSec * 1.25;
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

    // Merge micro-gaps (< 40ms) between same-pitch notes (not re-articulated)
    const merged = [];
    rawNotes.forEach(n => {
      const prev = merged[merged.length - 1];
      if (prev && prev.midi === n.midi && (n.startSec - (prev.startSec + prev.durationSec)) < 0.04) {
        prev.durationSec = (n.startSec + n.durationSec) - prev.startSec;
      } else {
        merged.push(Object.assign({}, n));
      }
    });

    const bpm = estimateBpm(merged);
    const key = detectKey(merged);
    return { notes: merged, bpm, key };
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

    // Snap starts and durations to grid
    const snapped = rawNotes.map(n => {
      const startBeat = Math.max(0, Math.round(((n.startSec - t0) / beatSec) / stepBeats) * stepBeats);
      const rawBeats = Math.max(stepBeats, Math.round((n.durationSec / beatSec) / stepBeats) * stepBeats);
      return { midi: n.midi, startBeat, beats: rawBeats };
    });

    // Resolve overlaps & insert rests
    const timeline = [];
    let cursor = 0;
    for (let i = 0; i < snapped.length; i++) {
      const cur = snapped[i];
      let start = Math.max(cursor, cur.startBeat);
      if (start > cursor + 0.001) {
        const gap = Math.round((start - cursor) * 4) / 4;
        if (gap >= stepBeats) {
          decomposeBeats(gap).forEach(b => timeline.push({ midi: null, beats: b }));
          cursor = start;
        }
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

        bar.forEach((ev, eIdx) => {
          const nx = bx + padLeft + (accW / sumW) * usable;
          accW += weights[eIdx];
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

          const sp = midiToSpell(ev.midi, keyObj.flats);
          const ny = yForStep(staffTop, sp.step);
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

          // Stem + flags (all notes < whole)
          if (ev.beats < 3.75) {
            const stemUp = sp.step < 34; // below B4 -> stem up
            const sx = stemUp ? nx + 5.2 : nx - 5.2;
            const sy1 = ny;
            const sy2 = stemUp ? ny - 30 : ny + 30;
            out.push(`<line x1="${sx}" y1="${sy1}" x2="${sx}" y2="${sy2}" class="note-stem" />`);

            // Flags for eighth (0.5 / 0.75) and sixteenth (0.25)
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
    const metroToggle = el('score-metro-toggle');
    const recStatus = el('score-rec-status');
    const tunerReadout = el('score-tuner');

    const trimPanel = el('score-trim-panel');
    const waveCanvas = el('score-waveform');
    const trimStartSlider = el('score-trim-start');
    const trimEndSlider = el('score-trim-end');
    const trimInfo = el('score-trim-info');
    const origPlayBtn = el('score-orig-play');
    const analyzeBtn = el('score-analyze-btn');
    const sensSlider = el('score-sensitivity');

    const titleInput = el('score-title-input');
    const bpmInput = el('score-bpm');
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
      events: [],           // editable timeline { midi, beats }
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

    function runAnalysis() {
      if (!state.audioSamples) return;
      const startIdx = Math.max(0, Math.floor(state.trimStart * state.sampleRate));
      const endIdx = Math.min(state.audioSamples.length, Math.ceil(state.trimEnd * state.sampleRate));
      if (endIdx - startIdx < 2048) {
        setStatus('选区太短了，请至少选择 0.5 秒以上的旋律。', true);
        return;
      }
      const slice = state.audioSamples.subarray(startIdx, endIdx);
      const sensitivity = sensSlider ? Number(sensSlider.value) / 100 : 0.55;
      const res = analyzeAudioSamples(slice, state.sampleRate, { sensitivity });
      state.rawNotes = res.notes;
      if (!res.notes.length) {
        state.events = [];
        state.selectedIdx = -1;
        renderScore();
        setStatus('这段音频里没有识别到清晰的单音旋律（可尝试调高灵敏度，或选择更干净的独奏/哼唱片段）。', true);
        return;
      }
      state.bpm = res.bpm;
      state.baseKeyId = res.key.id;
      state.keyId = res.key.id;
      state.transpose = 0;

      // Auto-suggest +1 octave if median pitch is below G3 (common for humming)
      const medMidi = medianOf(res.notes.map(n => n.midi));
      if (medMidi < TREBLE_MIN_MIDI) state.transpose = 12;

      state.events = quantizeNotes(state.rawNotes, { bpm: state.bpm, grid: state.grid });
      state.selectedIdx = -1;
      renderScore();
      const octNote = state.transpose === 12 ? '（检测到偏低音域，已自动升高一个八度适配高音谱表）' : '';
      setStatus(`识别完成：提取 ${res.notes.length} 个音符，估算速度 ${state.bpm} BPM，推测调号 ${res.key.label}${octNote}`);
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
        const len = audioBuf.length;
        const mono = new Float32Array(len);
        const ch = audioBuf.numberOfChannels;
        for (let c = 0; c < ch; c++) {
          const data = audioBuf.getChannelData(c);
          for (let i = 0; i < len; i++) mono[i] += data[i] / ch;
        }
        loadAudioBuffer(mono, audioBuf.sampleRate, file.name);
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
            const mono = new Float32Array(audioBuf.length);
            mono.set(audioBuf.getChannelData(0));
            const now = new Date();
            const stamp = `${now.getMonth() + 1}月${now.getDate()}日 ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} 录音`;
            loadAudioBuffer(mono, audioBuf.sampleRate, stamp);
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

        // Optional metronome
        if (metroToggle && metroToggle.checked) {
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
        const loop = () => {
          if (!state.isRecording) return;
          const elapsed = (Date.now() - recStartMs) / 1000;
          if (recStatus) recStatus.textContent = `REC ${fmtSec(elapsed)}`;
          recAnalyser.getFloatTimeDomainData(timeBuf);
          let sum = 0;
          for (let i = 0; i < timeBuf.length; i++) sum += timeBuf[i] * timeBuf[i];
          const rms = Math.sqrt(sum / timeBuf.length);
          if (rms > 0.012) {
            const p = detectPitchYIN(timeBuf, ctx.sampleRate, { threshold: 0.16 });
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

    if (titleInput) titleInput.addEventListener('input', () => { state.title = titleInput.value; });
    if (bpmInput) bpmInput.addEventListener('change', () => {
      state.bpm = Math.max(40, Math.min(220, Number(bpmInput.value) || 100));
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
      detectPitchYIN,
      analyzeAudioSamples,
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
