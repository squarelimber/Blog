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

  // ---- MIDI binary export ----
  const midiBytes = api.exportMidiBytes(api.getState().events, { bpm: 108, transposeSemitones: 0 });
  const headerStr = String.fromCharCode(midiBytes[0], midiBytes[1], midiBytes[2], midiBytes[3]);
  const trkStr = String.fromCharCode(midiBytes[14], midiBytes[15], midiBytes[16], midiBytes[17]);
  const eotOk = midiBytes[midiBytes.length - 3] === 0xff && midiBytes[midiBytes.length - 2] === 0x2f && midiBytes[midiBytes.length - 1] === 0x00;
  check('MIDI header MThd', headerStr === 'MThd');
  check('MIDI track MTrk', trkStr === 'MTrk');
  check('MIDI end-of-track meta', eotOk);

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
