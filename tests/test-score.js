const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const BLOG = path.join(__dirname, '..');
const vc = new VirtualConsole();
const jsErrors = [];
vc.on('jsdomError', e => jsErrors.push('jsdomError: ' + e.message));
vc.on('error', (...a) => jsErrors.push('console.error: ' + a.join(' ')));

function loadSPA() {
  let html = fs.readFileSync(path.join(BLOG, 'index.html'), 'utf8')
    .replace(/<script src="music\.config\.js" defer><\/script>/g, '')
    .replace(/<script src="router\.js" defer><\/script>/g, '')
    .replace(/<script src="score\.js[^"]*" defer><\/script>/g, '')
    .replace(/<script src="site\.js" defer><\/script>/g, '');
  const cfg = { username: '', password: '', base: '/music', pollInterval: 30000, fallback: { title: 'Demo', artist: 'PD', src: '/assets/music/demo.mp3', cover: '' } };
  const files = ['music.config.js', 'router.js', 'score.js', 'site.js'];
  const body = files.map(f => {
    let s = '<script>' + fs.readFileSync(path.join(BLOG, f), 'utf8') + '</script>';
    if (f === 'music.config.js') s += '<script>window.MUSIC_CONFIG = ' + JSON.stringify(cfg) + ';</script>';
    return s;
  }).join('');
  html = html.replace('</body>', body + '</body>');

  const dom = new JSDOM(html, {
    url: 'http://localhost/',
    runScripts: 'dangerously',
    virtualConsole: vc,
    pretendToBeVisual: true,
    beforeParse(w) {
      if (!w.TextEncoder) w.TextEncoder = globalThis.TextEncoder;
      w.IntersectionObserver = class { observe() {} disconnect() {} };
      w.scrollTo = () => {};
      w.HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
      w.HTMLMediaElement.prototype.pause = function () {};
      w.HTMLMediaElement.prototype.load = function () {};
      w.fetch = async () => ({ ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'ok', nowPlaying: [] } }) });
    }
  });
  return { dom, w: dom.window };
}

function makeSine(freq, durSec, sr) {
  const n = Math.floor(durSec * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // Gentle fade in/out envelope
    const env = Math.min(1, i / (sr * 0.015), (n - 1 - i) / (sr * 0.015));
    out[i] = 0.6 * env * Math.sin(2 * Math.PI * freq * (i / sr));
  }
  return out;
}

// Realistic acoustic bowed-string tone: strong 2nd/3rd harmonics + vibrato + 50Hz room hum + detune
function makeAcousticNote(midi, durSec, sr, opts) {
  opts = opts || {};
  const detuneCents = opts.detuneCents || 0;
  const baseFreq = 440 * Math.pow(2, (midi + detuneCents / 100 - 69) / 12);
  const n = Math.floor(durSec * sr);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, i / (sr * 0.025), (n - 1 - i) / (sr * 0.025));
    const vib = opts.vibrato ? Math.pow(2, (0.22 * Math.sin(2 * Math.PI * 5.5 * t)) / 12) : 1;
    phase += (2 * Math.PI * baseFreq * vib) / sr;
    // Strong 2nd harmonic (1.35x fundamental!) typical of acoustic violin G/D strings
    const sig = 0.30 * Math.sin(phase)
      + 0.40 * Math.sin(2 * phase + 0.4)
      + 0.22 * Math.sin(3 * phase + 0.9)
      + 0.10 * Math.sin(4 * phase)
      + 0.05 * Math.sin(5 * phase);
    const hum50 = 0.14 * Math.sin(2 * Math.PI * 50 * t);
    out[i] = env * sig + hum50;
  }
  return out;
}

function concatBuffers(parts) {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Float32Array(total);
  let off = 0;
  parts.forEach(p => { out.set(p, off); off += p.length; });
  return out;
}

const ready = w => new Promise(res => {
  if (w.document.readyState === 'complete' || w.document.readyState === 'interactive') return res();
  const t = setTimeout(res, 400);
  w.document.addEventListener('DOMContentLoaded', () => { clearTimeout(t); res(); });
});

(async () => {
  let failures = 0;
  const check = (name, cond) => {
    if (cond) console.log('PASS  ' + name);
    else { failures++; console.log('FAIL  ' + name); }
  };

  const { w } = loadSPA();
  await ready(w);
  const doc = w.document;
  const api = w.__score;

  // ---- Routing & Navigation ----
  check('nav has score link', !!doc.querySelector('nav a[href="#/score"]'));
  check('elsewhere has score link', !!doc.querySelector('#elsewhere a[href="#/score"]'));
  check('score view hidden initially', doc.querySelector('#view-score').hidden);

  w.__router.show('score');
  check('score view visible after nav', !doc.querySelector('#view-score').hidden);
  check('score title updated', doc.title.indexOf('旋律转谱') !== -1);
  check('score decrail label SCORE STUDIO', doc.querySelector('.site-decrail span').textContent === 'SCORE STUDIO');

  // ---- Demo melody & SVG rendering ----
  check('demo SVG rendered', !!doc.querySelector('#score-sheet svg.score-svg'));
  check('demo has treble clef path', !!doc.querySelector('#score-sheet .clef-path'));
  check('demo has 2 sharps in D major', doc.querySelectorAll('#score-sheet .key-acc').length >= 2);
  check('demo renders notes', doc.querySelectorAll('#score-sheet .score-note').length >= 28);
  check('demo range hint is ok', doc.querySelector('#score-range-hint').classList.contains('is-ok'));

  // ---- DSP YIN pitch detection accuracy ----
  const sr = 22050;
  [
    ['G3 (196 Hz)', 196.0],
    ['A4 (440 Hz)', 440.0],
    ['D5 (587.33 Hz)', 587.33],
    ['E5 (659.25 Hz)', 659.25]
  ].forEach(([label, hz]) => {
    const frame = makeSine(hz, 2048 / sr, sr);
    const res = api.detectPitchYIN(frame, sr);
    const ok = res && Math.abs(res.freq - hz) / hz < 0.015;
    check('YIN pitch ' + label, ok);
  });

  // ---- Multi-note melody analysis (G3 -> D4 -> A4 -> E5) ----
  const gap = new Float32Array(Math.floor(sr * 0.08));
  const melody = concatBuffers([
    makeSine(196.00, 0.42, sr), gap,
    makeSine(293.66, 0.42, sr), gap,
    makeSine(440.00, 0.42, sr), gap,
    makeSine(659.25, 0.42, sr)
  ]);
  const analyzed = api.analyzeAudioSamples(melody, sr, { sensitivity: 0.55 });
  const midis = analyzed.notes.map(n => n.midi);
  check('analyzeAudioSamples detects 4 notes', midis.length === 4);
  check('analyzeAudioSamples exact pitches [55,62,69,76]', JSON.stringify(midis) === JSON.stringify([55, 62, 69, 76]));
  if (JSON.stringify(midis) !== JSON.stringify([55, 62, 69, 76])) console.log('  got open:', analyzed.notes);

  // ---- Realistic acoustic Ode to Joy (strong 2nd harmonic + 50Hz hum + vibrato + -28c detune + 75ms bow gaps) ----
  const bowGap = new Float32Array(Math.floor(sr * 0.075));
  const odeNotes = [66, 66, 67, 69, 69, 67, 66, 64]; // F#4 F#4 G4 A4 A4 G4 F#4 E4 at ~100 BPM
  const odeParts = [];
  odeNotes.forEach((m, idx) => {
    odeParts.push(makeAcousticNote(m, 0.52, sr, { vibrato: true, detuneCents: -28 }));
    if (idx < odeNotes.length - 1) odeParts.push(bowGap);
  });
  const odeBuf = concatBuffers(odeParts);
  const odeRes = api.analyzeAudioSamples(odeBuf, sr, { sensitivity: 0.55, sourceMode: 'treble' });
  const odeMidis = odeRes.notes.map(n => n.midi);
  check('acoustic Ode to Joy: no octave flips / exact 8 notes', JSON.stringify(odeMidis) === JSON.stringify(odeNotes));
  if (JSON.stringify(odeMidis) !== JSON.stringify(odeNotes)) console.log('  got ode:', odeRes.notes);
  check('acoustic Ode to Joy: tuning calibration detects ~-28c', Math.abs(odeRes.tuningCents + 28) <= 12);
  const odeQuant = api.quantizeNotes(odeRes.notes, { bpm: 100, grid: 8 });
  const odeRests = odeQuant.filter(e => e.midi === null).length;
  check('acoustic Ode to Joy: bow gaps do not create stray rests', odeRests === 0);
  check('acoustic Ode to Joy: 8 clean quantized notes', odeQuant.length === 8);

  // ---- SVG Beaming for consecutive eighth notes ----
  api.loadEvents([{ midi: 62, beats: 0.5 }, { midi: 64, beats: 0.5 }, { midi: 66, beats: 0.5 }, { midi: 67, beats: 0.5 }, { midi: 69, beats: 2 }], { keyId: 'D', bpm: 100, timeSig: '4/4' });
  check('SVG renders beam bars for consecutive 1/8 notes', doc.querySelectorAll('#score-sheet .score-beam').length >= 2);

  // ---- Basic Pitch vendor files & Skyline polyphonic-to-melody extraction ----
  const bpDir = path.join(BLOG, 'assets', 'ai', 'basic-pitch');
  check('Basic Pitch vendored files present',
    fs.existsSync(path.join(bpDir, 'tf.es2017.min.js')) &&
    fs.existsSync(path.join(bpDir, 'basic-pitch.browser.js')) &&
    fs.existsSync(path.join(bpDir, 'model', 'model.json')) &&
    fs.existsSync(path.join(bpDir, 'model', 'group1-shard1of1.bin')) &&
    fs.existsSync(path.join(bpDir, 'LICENSE'))
  );
  // Load basic-pitch.browser.js into jsdom window to verify syntax & exports
  const bpScript = doc.createElement('script');
  bpScript.textContent = fs.readFileSync(path.join(bpDir, 'basic-pitch.browser.js'), 'utf8');
  doc.body.appendChild(bpScript);
  check('BasicPitchLib exported cleanly', !!(w.BasicPitchLib && w.BasicPitchLib.BasicPitch && w.BasicPitchLib.outputToNotesPoly && w.BasicPitchLib.noteFramesToTime));

  // Polyphonic lead violin (D5, E5, F#5, F#5, E5) over simultaneous lower guitar/piano accompaniment (D4, A4)
  const polyInput = [
    // accompaniment chords underneath
    { pitchMidi: 62, startTimeSeconds: 0.0, durationSeconds: 1.0, amplitude: 0.55 },
    { pitchMidi: 69, startTimeSeconds: 0.0, durationSeconds: 1.0, amplitude: 0.50 },
    { pitchMidi: 62, startTimeSeconds: 1.0, durationSeconds: 1.5, amplitude: 0.52 },
    // lead violin melody on top (including repeated F#5 -> F#5)
    { pitchMidi: 74, startTimeSeconds: 0.0, durationSeconds: 0.48, amplitude: 0.80 },
    { pitchMidi: 76, startTimeSeconds: 0.5, durationSeconds: 0.48, amplitude: 0.82 },
    { pitchMidi: 78, startTimeSeconds: 1.0, durationSeconds: 0.46, amplitude: 0.85 },
    { pitchMidi: 78, startTimeSeconds: 1.5, durationSeconds: 0.46, amplitude: 0.84 },
    { pitchMidi: 76, startTimeSeconds: 2.0, durationSeconds: 0.48, amplitude: 0.80 }
  ];
  const skyline = api.extractMelodySkyline(polyInput, { sourceMode: 'mixed', sensitivity: 0.55 });
  const skyMidis = skyline.notes.map(n => n.midi);
  check('extractMelodySkyline isolates top lead melody & splits repeats', JSON.stringify(skyMidis) === JSON.stringify([74, 76, 78, 78, 76]));

  // Overtone ghost suppression (+19 semitones weaker harmonic from real Basic Pitch output on violin)
  const overtoneInput = [
    { pitchMidi: 66, startTimeSeconds: 0.0, durationSeconds: 0.48, amplitude: 0.74 },
    { pitchMidi: 67, startTimeSeconds: 0.52, durationSeconds: 0.48, amplitude: 0.76 },
    { pitchMidi: 86, startTimeSeconds: 0.52, durationSeconds: 0.41, amplitude: 0.35 }, // 3rd harmonic ghost
    { pitchMidi: 69, startTimeSeconds: 1.04, durationSeconds: 0.48, amplitude: 0.74 },
    { pitchMidi: 88, startTimeSeconds: 1.03, durationSeconds: 0.42, amplitude: 0.38 }, // 3rd harmonic ghost
    { pitchMidi: 64, startTimeSeconds: 1.57, durationSeconds: 0.49, amplitude: 0.74 },
    { pitchMidi: 83, startTimeSeconds: 1.56, durationSeconds: 0.41, amplitude: 0.31 }  // 3rd harmonic ghost
  ];
  const cleanOver = api.extractMelodySkyline(overtoneInput, { sourceMode: 'mixed', sensitivity: 0.55 });
  check('extractMelodySkyline suppresses weaker +19 overtone ghosts', JSON.stringify(cleanOver.notes.map(n => n.midi)) === JSON.stringify([66, 67, 69, 64]));

  const resampled48 = await api.resampleTo22050(new Float32Array(48000), 48000);
  check('resampleTo22050 resamples 1s 48kHz -> 22050 samples', resampled48.length === 22050);

  const quietMic = makeSine(440, 0.2, 22050).map(v => v * 0.06); // ~0.036 peak
  const normed = api.normalizeAudio(quietMic, 0.88, 24);
  let normPeak = 0;
  for (let i = 0; i < normed.samples.length; i++) normPeak = Math.max(normPeak, Math.abs(normed.samples[i]));
  check('normalizeAudio boosts quiet mic to ~0.88 peak without clipping', normPeak > 0.82 && normPeak <= 0.90 && normed.gainDb >= 20);

  const engineSel = doc.querySelector('#score-engine-mode');
  check('engine selector defaults to ai', engineSel && engineSel.value === 'ai');
  engineSel.value = 'dsp';
  engineSel.dispatchEvent(new w.Event('change', { bubbles: true }));
  check('engine selector switches to dsp', api.getState().engineMode === 'dsp');

  // ---- Treble range warning + octave shift + key preset ----
  api.loadEvents([{ midi: 48, beats: 1 }, { midi: 52, beats: 1 }, { midi: 55, beats: 2 }], { keyId: 'C', bpm: 100, timeSig: '4/4' });
  check('low notes trigger range warning', doc.querySelector('#score-range-hint').classList.contains('is-warn'));
  check('low notes marked .is-oor in SVG', doc.querySelectorAll('#score-sheet .score-ev.is-oor').length === 2);

  doc.querySelector('#score-oct-up').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('+1 octave clears range warning', doc.querySelector('#score-range-hint').classList.contains('is-ok'));
  check('+1 octave removes .is-oor', doc.querySelectorAll('#score-sheet .score-ev.is-oor').length === 0);

  doc.querySelector('#score-key-presets button[data-target-key="G"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('preset switches key to G', api.getState().keyId === 'G');

  // ---- Click note + inline edit ----
  const firstBefore = api.getState().events[0].midi;
  doc.querySelector('#score-sheet .score-note').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('clicking note shows editor bar', !doc.querySelector('#score-note-editor').hidden);
  doc.querySelector('#score-note-editor button[data-act="pitch-up"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('pitch-up increments note midi by 1', api.getState().events[0].midi === firstBefore + 1);

  // ---- Text notation apply & ledger lines / rests ----
  doc.querySelector('#score-notation-text').value = 'G3/4 D4/4 A4/4 E5/4 | A5/2 R/2';
  doc.querySelector('#score-notation-apply').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('notation text parsed 6 events', api.getState().events.length === 6);
  check('ledger lines rendered for G3 & A5', doc.querySelectorAll('#score-sheet .ledger-line').length >= 3);
  check('rest rendered for R/2', doc.querySelectorAll('#score-sheet .score-rest').length >= 1);

  // ---- MIDI binary export & round-trip import ----
  const midiBytes = api.exportMidiBytes(api.getState().events, { bpm: 108, transposeSemitones: 0 });
  const headerStr = String.fromCharCode(midiBytes[0], midiBytes[1], midiBytes[2], midiBytes[3]);
  const trkStr = String.fromCharCode(midiBytes[14], midiBytes[15], midiBytes[16], midiBytes[17]);
  const eotOk = midiBytes[midiBytes.length - 3] === 0xff && midiBytes[midiBytes.length - 2] === 0x2f && midiBytes[midiBytes.length - 1] === 0x00;
  check('MIDI header MThd', headerStr === 'MThd');
  check('MIDI track MTrk', trkStr === 'MTrk');
  check('MIDI end-of-track meta', eotOk);

  const midiRound = api.parseMidiBytes(midiBytes);
  check('MIDI round-trip import recovers bpm & notes', !!midiRound && midiRound.bpm === 108 && midiRound.events.length >= 5);

  // ---- v2 Score Editor: ALL Durations (1..64, single/double dot, triplets) ----
  check('all 7 standard duration bases supported [1,2,4,8,16,32,64]', JSON.stringify(api.DURATION_BASES) === JSON.stringify([1, 2, 4, 8, 16, 32, 64]));
  check('exact tick math: 64th=12, 32nd=24, 8th-triplet=64, 3*8th-triplet=1 beat (192)',
    api.rhythmToTicks(64, 0, 0) === 12 &&
    api.rhythmToTicks(32, 0, 0) === 24 &&
    api.rhythmToTicks(8, 0, 3) === 64 &&
    api.rhythmToTicks(8, 0, 3) * 3 === api.TICKS_PER_BEAT &&
    api.rhythmToTicks(4, 2, 0) === 336);

  // Load rich score exercising ALL durations (1, 2.., 8, 8t*3, 16, 32*2, 64*2) + dynamics + hairpins + articulations + bowing + fingering + slur + tie
  const richEvents = [
    { midi: 60, base: 1, dyn: 'pp' },                                        // Bar 1: 4 beats
    { midi: 62, base: 2, dots: 2, dyn: 'mf', artic: 'tenuto', bow: 'down', finger: '1' }, // Bar 2: 3.5 beats
    { midi: 64, base: 8 },                                                    // Bar 2: +0.5 = 4.0 beats
    { midi: 64, base: 8, tuplet: 3, hairpin: 'cresc', slur: true },          // Bar 3 beat 1: triplet 1/3
    { midi: 65, base: 8, tuplet: 3, hairpin: 'cresc', slur: true },          // Bar 3 beat 1: triplet 2/3
    { midi: 67, base: 8, tuplet: 3, hairpin: 'cresc', slur: true },          // Bar 3 beat 1: triplet 3/3 (= 1.0 beat exact!)
    { midi: 69, base: 16, artic: 'staccato', bow: 'up', finger: '3' },
    { midi: 71, base: 32 },
    { midi: 72, base: 32 },
    { midi: 74, base: 64 },
    { midi: 76, base: 64, dyn: 'ff', artic: 'accent' },
    { midi: 76, base: 4, tie: true },
    { midi: 76, base: 4, artic: 'fermata' },
    { midi: null, base: 32 },
    { midi: null, base: 64 }
  ];
  api.loadEvents(richEvents, { keyId: 'C', bpm: 120, timeSig: '4/4', title: 'Full Duration Test' });
  check('SVG renders double augmentation dots (.note-dot >= 2)', doc.querySelectorAll('#score-sheet .note-dot').length >= 2);
  check('SVG renders triplet bracket & numeral 3', !!doc.querySelector('#score-sheet .score-tuplet-bracket') && !!doc.querySelector('#score-sheet .score-tuplet-num'));
  check('SVG renders 3rd/4th sub-beams for 32nd & 64th notes', doc.querySelectorAll('#score-sheet .score-beam-sub').length >= 2);
  check('SVG renders dynamics (pp / mf / ff)', doc.querySelectorAll('#score-sheet .score-dyn').length >= 3);
  check('SVG renders crescendo hairpin', doc.querySelectorAll('#score-sheet .score-hairpin').length >= 1);
  check('SVG renders slur arc', doc.querySelectorAll('#score-sheet .score-slur').length >= 1);
  check('SVG renders articulations & fermata', doc.querySelectorAll('#score-sheet .score-artic-stroke, #score-sheet .score-artic-fill').length >= 4);
  check('SVG renders bowing & fingering', doc.querySelectorAll('#score-sheet .score-bow').length >= 2 && doc.querySelectorAll('#score-sheet .score-finger').length >= 2);
  check('SVG renders 32nd & 64th rests', !!doc.querySelector('#score-sheet .score-rest[data-base="32"]') && !!doc.querySelector('#score-sheet .score-rest[data-base="64"]'));

  // ---- Expression-aware playback resolver ----
  const resolved = api.resolvePlaybackEvents(richEvents, 0);
  const evPP = resolved.find(r => r.sourceIdx === 0);
  const evFF = resolved.find(r => r.sourceIdx === 10);
  const evStac = resolved.find(r => r.sourceIdx === 6);
  const evTied = resolved.find(r => r.sourceIdx === 11);
  const evC1 = resolved.find(r => r.sourceIdx === 3);
  const evC3 = resolved.find(r => r.sourceIdx === 5);
  check('playback dynamics: ff louder & higher MIDI velocity than pp', evFF.gain > evPP.gain * 3 && evFF.vel > evPP.vel + 50);
  check('playback crescendo: gain rises smoothly across hairpin', evC3.gain > evC1.gain);
  check('playback staccato: shortens gate < 0.55', evStac.gate < 0.55);
  check('playback tie + fermata: merges tied notes & extends duration', evTied.endSourceIdx === 12 && evTied.beats > 3.0);

  // ---- Interactive duration buttons, dynamics, split/merge, undo/redo, piano & shortcuts ----
  doc.querySelector('#score-sheet .score-note').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  doc.querySelector('#score-note-editor button[data-base="32"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('clicking 32nd duration button sets base=32', api.getState().events[0].base === 32);
  doc.querySelector('#score-note-editor button[data-act="dot-2"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('clicking double-dot sets dots=2', api.getState().events[0].dots === 2);
  doc.querySelector('#score-note-editor button[data-dyn="sfz"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('clicking sfz dynamic sets dyn=sfz', api.getState().events[0].dyn === 'sfz');
  doc.querySelector('#score-undo-btn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('undo reverts dynamic change', api.getState().events[0].dyn === 'pp');
  doc.querySelector('#score-redo-btn').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('redo reapplies sfz dynamic', api.getState().events[0].dyn === 'sfz');

  // Split 1 note into 2 halves, then merge back
  const countBeforeSplit = api.getState().events.length;
  doc.querySelector('#score-note-editor button[data-act="split-half"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('split-half splits 32nd into two 64ths', api.getState().events.length === countBeforeSplit + 1 && api.getState().events[0].base === 64 && api.getState().events[1].base === 64);
  doc.querySelector('#score-note-editor button[data-act="merge-next"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('merge-next restores event count', api.getState().events.length === countBeforeSplit);

  // Mini piano toggle & click sets pitch
  doc.querySelector('#score-note-editor button[data-act="toggle-piano"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('piano keyboard opens with 25 keys', !doc.querySelector('#score-piano').hidden && doc.querySelectorAll('#score-piano-keys .score-pkey').length === 25);
  doc.querySelector('#score-piano-keys .score-pkey[data-midi="72"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('clicking piano key C5 sets selected note to midi 72', api.getState().events[0].midi === 72);

  // Extended text notation round-trip
  const extText = 'C4/32@pp!stac D4/64~ E4/8t F4/8t G4/8t A4/4..@ff!ferm^down#2';
  const extParsed = api.parseNotationText(extText);
  check('extended notation parses 32nd, 64th, double-dot, triplet, dynamics & bowing',
    extParsed.length === 6 &&
    extParsed[0].base === 32 && extParsed[0].dyn === 'pp' && extParsed[0].artic === 'staccato' &&
    extParsed[1].base === 64 && extParsed[1].tie === true &&
    extParsed[2].tuplet === 3 &&
    extParsed[5].dots === 2 && extParsed[5].dyn === 'ff' && extParsed[5].artic === 'fermata' && extParsed[5].bow === 'down' && extParsed[5].finger === '2');

  // MusicXML 3.1 export & round-trip import
  const xmlStr = api.exportMusicXml(richEvents, { title: 'XML Roundtrip', bpm: 112, timeSig: '4/4', keyId: 'D', transposeSemitones: 0 });
  check('MusicXML export contains 64th, time-modification & dynamics',
    xmlStr.indexOf('<type>64th</type>') !== -1 &&
    xmlStr.indexOf('<actual-notes>3</actual-notes>') !== -1 &&
    xmlStr.indexOf('<ff/>') !== -1 &&
    xmlStr.indexOf('<down-bow/>') !== -1);
  const xmlBack = api.parseMusicXml(xmlStr);
  check('MusicXML round-trip import recovers title, bpm, key & events',
    !!xmlBack && xmlBack.title === 'XML Roundtrip' && xmlBack.bpm === 112 && xmlBack.keyId === 'D' && xmlBack.events.length >= 12);

  w.close && w.close();

  if (jsErrors.length) {
    failures++;
    console.log('JS ERRORS:');
    jsErrors.forEach(e => console.log('  ' + e));
  } else {
    console.log('PASS  no jsdom errors');
  }

  console.log(failures === 0 ? '\nALL TESTS PASSED' : '\n' + failures + ' TEST(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})();
