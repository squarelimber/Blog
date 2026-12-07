(() => {
  'use strict';

  /* ============================================================
     CHOCOCAKE · COMPREHENSIVE COGNITIVE ASSESSMENT v2 (45 ITEMS / 40 MIN)
     High-Rigor Adaptive-Pool 4-Domain Battery (APM Set II / Mensa / CHC inspired):
       Part 1 (Gf): Fluid Graphical Matrices — 15 procedural SVG 3×3 multi-rule items (6 options)
       Part 2 (Gv): Visual-Spatial Manipulation — 10 procedural 2D/3D vector-exact items (4 options)
       Part 3 (Gq): Quantitative & Algebraic Logic — 10 parameterized hard math/matrix items (4 options)
       Part 4 (RG): Formal Deductive Logic — 10 drawn from 26 distinct hard logic scenarios (4 options)
     Key Features:
       - Anti-repetition engine (localStorage rolling history + fresh seeded parameters + option shuffling)
       - Exact 3D rigid-body cube-net folder & multi-fold geometric reflection solver
       - Single-viewport cockpit UI support + keyboard shortcuts (A-F/1-6, ←/→, M)
       - Conservative SD=15 IQ band estimator + normal bell curve + full 45-item review
     ============================================================ */

  const STORAGE_KEY = 'chococake-iq-v3';
  const HISTORY_KEY = 'chococake-iq-history-v3';
  const NAME_KEY = 'cc-assess-name';
  const TOTAL_TIME_SEC = 40 * 60;
  const TIER_WEIGHTS = { 1: 1.0, 2: 1.35, 3: 1.75, 4: 2.25, 5: 3.0 };

  const DOMAINS = {
    gf: { code: 'Gf', name: '流体图形推理', en: 'Fluid Matrix Reasoning', desc: '通过抽象模式识别、耦合规则提取与图形逻辑运算（双向异或、环面移位、双轨叠加）解决陌生问题的核心推理能力。' },
    gv: { code: 'Gv', name: '视觉空间操作', en: 'Visual-Spatial Processing', desc: '在脑海中对二维/三维几何结构进行精确旋转、斜轴镜像折纸展开与多展开图三维手性重构的能力。' },
    gq: { code: 'Gq', name: '定量数理逻辑', en: 'Quantitative Reasoning', desc: '发现高阶数列、非线性矩阵背后的确定性代数结构、概率条件与组合约束关系的能力。' },
    rg: { code: 'RG', name: '形式演绎逻辑', en: 'Formal Deductive Logic', desc: '依据严格命题逻辑、真值表消去、环桌约束、集合下界与公共知识推理得出唯一必然结论的能力。' }
  };
  const DOMAIN_ORDER = ['gf', 'gv', 'gq', 'rg'];

  /* ---------------- Seeded PRNG & Utilities ---------------- */
  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rInt(rng, lo, hi) {
    return lo + Math.floor(rng() * (hi - lo + 1));
  }
  function rPick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }
  function rShuffle(rng, arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }
  function mod(n, m) {
    return ((n % m) + m) % m;
  }

  function shuffleOptions(rng, opts, correctIdx) {
    const tagged = opts.map((o, i) => ({ o, ok: i === correctIdx }));
    const shuf = rShuffle(rng, tagged);
    return {
      options: shuf.map(x => x.o),
      answer: shuf.findIndex(x => x.ok)
    };
  }

  function buildUniqueOptions(rng, correctOpt, distractorCandidates, targetLen) {
    const keyOf = o => (o.svg || o.text || '').trim();
    const out = [correctOpt];
    const seen = new Set([keyOf(correctOpt)]);
    for (let i = 0; i < distractorCandidates.length && out.length < targetLen; i++) {
      const c = distractorCandidates[i];
      if (!c) continue;
      const k = keyOf(c);
      if (k && !seen.has(k)) {
        seen.add(k);
        out.push(c);
      }
    }
    return shuffleOptions(rng, out, 0);
  }

  /* ---------------- SVG Primitives ---------------- */
  function drawBasicShape(shape, cx, cy, r, fillMode) {
    const cls = fillMode === 'solid' ? 'iq-fill'
      : (fillMode === 'striped' ? 'iq-stripe'
        : (fillMode === 'accent' ? 'iq-accent-fill' : 'iq-outline'));
    let el = '';
    if (shape === 'circle') {
      el = `<circle cx="${cx}" cy="${cy}" r="${r}" class="${cls}" />`;
    } else if (shape === 'square') {
      el = `<rect x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" class="${cls}" />`;
    } else if (shape === 'triangle') {
      const p = `${cx},${(cy - r * 1.12).toFixed(1)} ${(cx + r * 1.05).toFixed(1)},${(cy + r * 0.9).toFixed(1)} ${(cx - r * 1.05).toFixed(1)},${(cy + r * 0.9).toFixed(1)}`;
      el = `<polygon points="${p}" class="${cls}" />`;
    } else if (shape === 'diamond') {
      const p = `${cx},${(cy - r * 1.15).toFixed(1)} ${(cx + r * 1.05).toFixed(1)},${cy} ${cx},${(cy + r * 1.15).toFixed(1)} ${(cx - r * 1.05).toFixed(1)},${cy}`;
      el = `<polygon points="${p}" class="${cls}" />`;
    } else if (shape === 'hex') {
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
      }
      el = `<polygon points="${pts.join(' ')}" class="${cls}" />`;
    } else if (shape === 'cross') {
      const w = r * 0.36;
      el = `<path d="M ${(cx - w).toFixed(1)} ${(cy - r).toFixed(1)} H ${(cx + w).toFixed(1)} V ${(cy - w).toFixed(1)} H ${(cx + r).toFixed(1)} V ${(cy + w).toFixed(1)} H ${(cx + w).toFixed(1)} V ${(cy + r).toFixed(1)} H ${(cx - w).toFixed(1)} V ${(cy + w).toFixed(1)} H ${(cx - r).toFixed(1)} V ${(cy - w).toFixed(1)} H ${(cx - w).toFixed(1)} Z" class="${cls}" />`;
    } else if (shape === 'pent') {
      const pts = [];
      for (let i = 0; i < 5; i++) {
        const a = (Math.PI * 2 / 5) * i - Math.PI / 2;
        pts.push(`${(cx + r * 1.08 * Math.cos(a)).toFixed(1)},${(cy + r * 1.08 * Math.sin(a)).toFixed(1)}`);
      }
      el = `<polygon points="${pts.join(' ')}" class="${cls}" />`;
    }
    if (fillMode === 'striped') {
      el += `<line x1="${(cx - r * 0.72).toFixed(1)}" y1="${cy}" x2="${(cx + r * 0.72).toFixed(1)}" y2="${cy}" class="iq-stroke-thin" />`;
      el += `<line x1="${(cx - r * 0.45).toFixed(1)}" y1="${(cy - r * 0.45).toFixed(1)}" x2="${(cx + r * 0.45).toFixed(1)}" y2="${(cy - r * 0.45).toFixed(1)}" class="iq-stroke-thin" />`;
      el += `<line x1="${(cx - r * 0.45).toFixed(1)}" y1="${(cy + r * 0.45).toFixed(1)}" x2="${(cx + r * 0.45).toFixed(1)}" y2="${(cy + r * 0.45).toFixed(1)}" class="iq-stroke-thin" />`;
    }
    return el;
  }

  function svgCell(inner, cls) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" class="${cls || 'iq-cell-svg'}" aria-hidden="true">${inner}</svg>`;
  }

  function renderMatrixHTML(cells) {
    const out = ['<div class="iq-matrix-3x3">'];
    for (let i = 0; i < 8; i++) out.push(`<div class="iq-matrix-cell">${cells[i]}</div>`);
    out.push('<div class="iq-matrix-cell is-missing" aria-label="缺失图形"><span>?</span></div></div>');
    return out.join('');
  }

  function renderNumberMatrixHTML(rows) {
    const out = ['<div class="iq-num-matrix">'];
    rows.forEach(r => r.forEach(v => {
      out.push(v === '?' ? '<div class="iq-num-cell is-missing">?</div>' : `<div class="iq-num-cell">${v}</div>`);
    }));
    out.push('</div>');
    return out.join('');
  }

  function renderGrid9SVG(bits, accentBits) {
    let s = '';
    const size = 22, gap = 4, start = 13;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const idx = r * 3 + c;
        const x = start + c * (size + gap);
        const y = start + r * (size + gap);
        const on = (bits >> idx) & 1;
        s += `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="2" class="${on ? 'iq-bit-on' : 'iq-grid-box'}" />`;
        if (accentBits && ((accentBits >> idx) & 1)) {
          s += `<circle cx="${x + size / 2}" cy="${y + size / 2}" r="5.5" class="iq-accent-fill" />`;
        }
      }
    }
    return svgCell(s);
  }

  function renderSpokesSVG(bits) {
    let s = '<circle cx="50" cy="50" r="38" class="iq-grid-circle" />';
    for (let i = 0; i < 8; i++) {
      if ((bits >> i) & 1) {
        const a = (i * Math.PI) / 4 - Math.PI / 2;
        s += `<line x1="50" y1="50" x2="${(50 + 36 * Math.cos(a)).toFixed(1)}" y2="${(50 + 36 * Math.sin(a)).toFixed(1)}" class="iq-stroke-bold" />`;
      }
    }
    s += '<circle cx="50" cy="50" r="4.5" class="iq-fill" />';
    return svgCell(s);
  }

  function renderDualOrbitSVG(p1, p2) {
    let s = '<circle cx="50" cy="50" r="33" class="iq-grid-circle" />';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const x = (50 + 33 * Math.cos(a)).toFixed(1);
      const y = (50 + 33 * Math.sin(a)).toFixed(1);
      s += `<circle cx="${x}" cy="${y}" r="2.2" class="iq-grid-box" />`;
    }
    const a1 = (mod(p1, 8) * Math.PI) / 4 - Math.PI / 2;
    const a2 = (mod(p2, 8) * Math.PI) / 4 - Math.PI / 2;
    const x1 = 50 + 33 * Math.cos(a1), y1 = 50 + 33 * Math.sin(a1);
    const x2 = 50 + 33 * Math.cos(a2), y2 = 50 + 33 * Math.sin(a2);
    if (mod(p1, 8) === mod(p2, 8)) {
      s += `<circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="10.5" class="iq-outline" />`;
      s += `<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="5.5" class="iq-accent-fill" />`;
    } else {
      s += `<circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="7.5" class="iq-fill" />`;
      s += `<rect x="${(x2 - 6.5).toFixed(1)}" y="${(y2 - 6.5).toFixed(1)}" width="13" height="13" class="iq-accent-fill" />`;
    }
    return svgCell(s);
  }

  function renderDualHandsSVG(a1, a2) {
    let s = '<circle cx="50" cy="50" r="37" class="iq-outline" />';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      s += `<line x1="${(50 + 33 * Math.cos(a)).toFixed(1)}" y1="${(50 + 33 * Math.sin(a)).toFixed(1)}" x2="${(50 + 37 * Math.cos(a)).toFixed(1)}" y2="${(50 + 37 * Math.sin(a)).toFixed(1)}" class="iq-stroke-thin" />`;
    }
    const r1 = (mod(a1, 360) - 90) * Math.PI / 180;
    const r2 = (mod(a2, 360) - 90) * Math.PI / 180;
    s += `<line x1="50" y1="50" x2="${(50 + 30 * Math.cos(r1)).toFixed(1)}" y2="${(50 + 30 * Math.sin(r1)).toFixed(1)}" class="iq-stroke-bold" />`;
    s += `<circle cx="${(50 + 30 * Math.cos(r1)).toFixed(1)}" cy="${(50 + 30 * Math.sin(r1)).toFixed(1)}" r="3.5" class="iq-fill" />`;
    s += `<line x1="50" y1="50" x2="${(50 + 21 * Math.cos(r2)).toFixed(1)}" y2="${(50 + 21 * Math.sin(r2)).toFixed(1)}" class="iq-accent-stroke" />`;
    s += `<circle cx="${(50 + 21 * Math.cos(r2)).toFixed(1)}" cy="${(50 + 21 * Math.sin(r2)).toFixed(1)}" r="3.2" class="iq-accent-fill" />`;
    s += '<circle cx="50" cy="50" r="4" class="iq-fill" />';
    return svgCell(s);
  }

  function renderCompoundQuadSVG(shape, quadBits, cornerPos) {
    let s = drawBasicShape(shape, 50, 50, 38, 'outline');
    const coords = [[39, 39], [52, 39], [39, 52], [52, 52]];
    for (let i = 0; i < 4; i++) {
      const [x, y] = coords[i];
      s += `<rect x="${x}" y="${y}" width="10" height="10" class="${((quadBits >> i) & 1) ? 'iq-bit-on' : 'iq-grid-box'}" />`;
    }
    const corners = [[14, 14], [86, 14], [86, 86], [14, 86]];
    const [cx, cy] = corners[mod(cornerPos, 4)];
    s += `<circle cx="${cx}" cy="${cy}" r="6" class="iq-accent-fill" />`;
    return svgCell(s);
  }

  function renderConcentricSVG(outerOn, midBits, coreSolid) {
    let s = outerOn
      ? '<rect x="10" y="10" width="80" height="80" class="iq-outline" />'
      : '<rect x="10" y="10" width="80" height="80" class="iq-grid-circle" />';
    // 4 directional bars around middle ring
    const bars = [
      '<line x1="34" y1="22" x2="66" y2="22" class="iq-stroke-bold" />',
      '<line x1="78" y1="34" x2="78" y2="66" class="iq-stroke-bold" />',
      '<line x1="34" y1="78" x2="66" y2="78" class="iq-stroke-bold" />',
      '<line x1="22" y1="34" x2="22" y2="66" class="iq-stroke-bold" />'
    ];
    for (let i = 0; i < 4; i++) {
      if ((midBits >> i) & 1) s += bars[i];
    }
    s += coreSolid
      ? '<polygon points="50,35 63,50 50,65 37,50" class="iq-accent-fill" />'
      : '<polygon points="50,35 63,50 50,65 37,50" class="iq-outline" />';
    return svgCell(s);
  }

  function renderDotAlgebraSVG(blackN, accentN) {
    let s = '<line x1="12" y1="50" x2="88" y2="50" class="iq-grid-circle" />';
    const drawRow = (n, y, cls) => {
      const gap = 16;
      const startX = 50 - ((n - 1) * gap) / 2;
      let out = '';
      for (let i = 0; i < n; i++) out += `<circle cx="${(startX + i * gap).toFixed(1)}" cy="${y}" r="5.5" class="${cls}" />`;
      return out;
    };
    s += drawRow(blackN, 30, 'iq-fill');
    s += drawRow(accentN, 70, 'iq-accent-fill');
    return svgCell(s);
  }

  /* ============================================================
     PART 1 (Gf): 18 HIGH-RIGOR PROCEDURAL MATRIX ARCHETYPES
     ============================================================ */
  const SHAPE_POOL = ['circle', 'square', 'triangle', 'diamond', 'hex', 'cross'];
  const FILL_POOL = ['solid', 'outline', 'striped'];

  const GF_ARCHETYPES = [
    // 1. L1: Dual Latin Square (Shape × Fill)
    {
      id: 'gf_dual_latin', tier: 1,
      gen(rng) {
        const sh = rShuffle(rng, SHAPE_POOL).slice(0, 3);
        const fi = rShuffle(rng, FILL_POOL);
        const dirS = rPick(rng, [1, 2]);
        const dirF = dirS === 1 ? 2 : 1;
        const cell = (r, c) => svgCell(drawBasicShape(sh[(c + r * dirS) % 3], 50, 50, 29, fi[(c + r * dirF) % 3]));
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (r * 3 + c < 8) cells.push(cell(r, c));
        const ansS = sh[(2 + 2 * dirS) % 3], ansF = fi[(2 + 2 * dirF) % 3];
        const correct = { svg: svgCell(drawBasicShape(ansS, 50, 50, 29, ansF)) };
        const dists = [];
        sh.forEach(s => fi.forEach(f => {
          if (s !== ansS || f !== ansF) dists.push({ svg: svgCell(drawBasicShape(s, 50, 50, 29, f)) });
        }));
        const packed = buildUniqueOptions(rng, correct, rShuffle(rng, dists), 6);
        return {
          domain: 'gf', tier: 1, kind: 'matrix',
          prompt: '双重属性拉丁方：分析每行与每列中「几何形状」与「填充纹理」的独立分布规律，补全缺失格：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '每行与每列均包含 3 种不同形状与 3 种不同填充且互不重复；分别补齐第 3 行/第 3 列缺失的形状与填充即得唯一解。'
        };
      }
    },

    // 2. L1: Coupled Rotation + Count Progression
    {
      id: 'gf_rot_count', tier: 1,
      gen(rng) {
        const startAng = rPick(rng, [0, 90, 180, 270]);
        const colStep = rPick(rng, [90, 270]);
        const rowStep = 90;
        const render = (cnt, ang) => {
          let s = `<g transform="rotate(${mod(ang, 360)} 50 50)">`;
          s += '<line x1="50" y1="50" x2="50" y2="16" class="iq-stroke-bold" />';
          s += '<polygon points="50,11 43,23 57,23" class="iq-accent-fill" />';
          s += '</g>';
          const pts = [[32, 74], [50, 74], [68, 74], [41, 86], [59, 86]];
          for (let i = 0; i < cnt; i++) s += `<circle cx="${pts[i][0]}" cy="${pts[i][1]}" r="4.8" class="iq-fill" />`;
          return svgCell(s);
        };
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(render(r + c + 1, startAng + c * colStep + r * rowStep));
        }
        const ansCnt = 5, ansAng = mod(startAng + 2 * colStep + 2 * rowStep, 360);
        const correct = { svg: render(ansCnt, ansAng) };
        const dists = [
          { svg: render(4, ansAng) },
          { svg: render(3, ansAng) },
          { svg: render(5, ansAng + 90) },
          { svg: render(5, ansAng + 180) },
          { svg: render(4, ansAng + 90) },
          { svg: render(5, ansAng + 270) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 1, kind: 'matrix',
          prompt: '双规则耦合矩阵：同时追踪「箭头旋转角度」与「底部实心点数量」在行、列上的递增规律：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: `底部圆点数满足 行序号+列序号+1（右下角应为 5 个）；箭头每向右一列旋转 ${colStep === 90 ? '顺时针 90°' : '逆时针 90°'}，每向下一行顺时针旋转 90°。`
        };
      }
    },

    // 3. L2: 3×3 Bitmask Grid Row XOR
    {
      id: 'gf_grid_xor_row', tier: 2,
      gen(rng) {
        const randMask = () => {
          let m = 0;
          const cnt = rInt(rng, 3, 5);
          const idxs = rShuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, cnt);
          idxs.forEach(i => { m |= (1 << i); });
          return m;
        };
        const rows = [];
        for (let r = 0; r < 3; r++) {
          let a = randMask(), b = randMask();
          while ((a ^ b) === 0 || (a ^ b) === 511 || a === b || (a & b) === 0) { a = randMask(); b = randMask(); }
          rows.push([a, b, a ^ b]);
        }
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (r * 3 + c < 8) cells.push(renderGrid9SVG(rows[r][c]));
        const a = rows[2][0], b = rows[2][1], ans = rows[2][2];
        const correct = { svg: renderGrid9SVG(ans) };
        const dists = [
          { svg: renderGrid9SVG(a | b) },
          { svg: renderGrid9SVG(a & b) },
          { svg: renderGrid9SVG(ans ^ (1 << rInt(rng, 0, 8))) },
          { svg: renderGrid9SVG(ans ^ (1 << ((rInt(rng, 0, 8) + 3) % 9))) },
          { svg: renderGrid9SVG((~ans) & 511) },
          { svg: renderGrid9SVG(ans ^ 0b000010001) },
          { svg: renderGrid9SVG(ans ^ 0b000100010) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 2, kind: 'matrix',
          prompt: '九宫格图形逻辑运算：每行前两格通过某种确定的叠加规则生成第 3 格，求出右下角图形：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '每行满足严格「异或（XOR）」运算：前两格同为黑或同为白的位置变白，一黑一白的位置变黑（去同存异）。'
        };
      }
    },

    // 4. L2: Dual-Orbit Different Angular Velocities
    {
      id: 'gf_dual_orbit_vel', tier: 2,
      gen(rng) {
        const s1 = rInt(rng, 0, 7), s2 = (s1 + rInt(rng, 2, 5)) % 8;
        const c1 = rPick(rng, [1, 2]), c2 = rPick(rng, [-1, -2, 3]);
        const r1 = rPick(rng, [2, 3]), r2 = rPick(rng, [1, -1]);
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(renderDualOrbitSVG(s1 + c * c1 + r * r1, s2 + c * c2 + r * r2));
        }
        const ans1 = mod(s1 + 2 * c1 + 2 * r1, 8);
        const ans2 = mod(s2 + 2 * c2 + 2 * r2, 8);
        const correct = { svg: renderDualOrbitSVG(ans1, ans2) };
        const dists = [
          { svg: renderDualOrbitSVG(ans1 + 1, ans2) },
          { svg: renderDualOrbitSVG(ans1, ans2 + 1) },
          { svg: renderDualOrbitSVG(ans1 - 1, ans2) },
          { svg: renderDualOrbitSVG(ans1, ans2 - 1) },
          { svg: renderDualOrbitSVG(ans2, ans1) },
          { svg: renderDualOrbitSVG(ans1 + 2, ans2 + 2) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 2, kind: 'matrix',
          prompt: '双轨角速度矩阵：实心圆与琥珀方块沿 8 等分圆周各自按独立步长在行、列上移动，预测右下角位置：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: `实心圆每右移 1 列走 ${c1 > 0 ? '顺时针 ' + c1 : '逆时针 ' + (-c1)} 格、每下移 1 行走 ${r1} 格；琥珀方块每右移 1 列走 ${c2 > 0 ? '顺时针 ' + c2 : '逆时针 ' + (-c2)} 格、每下移 1 行走 ${r2 > 0 ? '顺时针 ' + r2 : '逆时针 ' + (-r2)} 格，分别定位即得唯一解。`
        };
      }
    },

    // 5. L2: Triple-Rule Latin + Pointer Rotation
    {
      id: 'gf_latin_rot_pointer', tier: 2,
      gen(rng) {
        const sh = rShuffle(rng, ['circle', 'square', 'hex', 'diamond']).slice(0, 3);
        const fi = rShuffle(rng, FILL_POOL);
        const baseAng = rPick(rng, [0, 90, 180, 270]);
        const render = (s, f, ang) => {
          const rad = (mod(ang, 360) - 90) * Math.PI / 180;
          const x2 = (50 + 22 * Math.cos(rad)).toFixed(1), y2 = (50 + 22 * Math.sin(rad)).toFixed(1);
          return svgCell(
            drawBasicShape(s, 50, 50, 34, f) +
            `<line x1="50" y1="50" x2="${x2}" y2="${y2}" class="iq-accent-stroke" />` +
            `<circle cx="${x2}" cy="${y2}" r="4.2" class="iq-accent-fill" />`
          );
        };
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(render(sh[(c + r) % 3], fi[(c + 2 * r) % 3], baseAng + (c + r) * 90));
        }
        const aS = sh[(2 + 2) % 3], aF = fi[(2 + 4) % 3], aA = mod(baseAng + 4 * 90, 360);
        const correct = { svg: render(aS, aF, aA) };
        const dists = [
          { svg: render(aS, aF, aA + 90) },
          { svg: render(aS, aF, aA + 180) },
          { svg: render(sh[0] === aS ? sh[1] : sh[0], aF, aA) },
          { svg: render(aS, fi[0] === aF ? fi[1] : fi[0], aA) },
          { svg: render(aS, fi[2] === aF ? fi[0] : fi[2], aA + 90) },
          { svg: render(sh[2] === aS ? sh[0] : sh[2], aF, aA + 270) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 2, kind: 'matrix',
          prompt: '三重耦合矩阵：同时满足外框形状拉丁方、填充纹理拉丁方以及内部琥珀指针的旋转规律：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '形状沿主对角循环、填充沿副对角循环（行列均不重复），内部琥珀指针每右移一列或下移一行均顺时针旋转 90°。'
        };
      }
    },

    // 6. L2: Nested Outer×Inner Opposite Shift + Polarity Flip
    {
      id: 'gf_nested_dual_shift', tier: 2,
      gen(rng) {
        const outSh = rShuffle(rng, ['circle', 'square', 'hex']).slice(0, 3);
        const inSh = rShuffle(rng, ['triangle', 'diamond', 'cross']).slice(0, 3);
        const render = (oS, iS, inv) => svgCell(
          drawBasicShape(oS, 50, 50, 37, inv ? 'striped' : 'outline') +
          drawBasicShape(iS, 50, 50, 15, inv ? 'outline' : 'accent')
        );
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(render(outSh[(c + r) % 3], inSh[(c + 2 * r) % 3], ((r + c) % 2) === 1));
        }
        const aO = outSh[1], aI = inSh[0], aInv = false;
        const correct = { svg: render(aO, aI, aInv) };
        const dists = [
          { svg: render(aO, aI, !aInv) },
          { svg: render(outSh[0], aI, aInv) },
          { svg: render(aO, inSh[1], aInv) },
          { svg: render(aO, inSh[2], aInv) },
          { svg: render(outSh[2], aI, !aInv) },
          { svg: render(outSh[0], inSh[1], !aInv) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 2, kind: 'matrix',
          prompt: '嵌套图形双循环：外框、内核分别按相反方向轮换，同时配色遵循棋盘格极性交替规律：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '外框与内核各自在每行每列构成拉丁方（互不重复），同时配色按 (行+列) 的奇偶性交替（右下角行+列为偶数，回归空心外框 + 琥珀实心内核）。'
        };
      }
    },

    // 7. L2: 8-Spoke Radial Row XOR
    {
      id: 'gf_spoke_xor_row', tier: 2,
      gen(rng) {
        const randSpoke = () => {
          let m = 0;
          rShuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7]).slice(0, rInt(rng, 3, 5)).forEach(i => { m |= (1 << i); });
          return m;
        };
        const rows = [];
        for (let r = 0; r < 3; r++) {
          let a = randSpoke(), b = randSpoke();
          while ((a ^ b) === 0 || (a & b) === 0 || (a ^ b) === 255) { a = randSpoke(); b = randSpoke(); }
          rows.push([a, b, a ^ b]);
        }
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (r * 3 + c < 8) cells.push(renderSpokesSVG(rows[r][c]));
        const a = rows[2][0], b = rows[2][1], ans = rows[2][2];
        const correct = { svg: renderSpokesSVG(ans) };
        const dists = [
          { svg: renderSpokesSVG(a | b) },
          { svg: renderSpokesSVG(a & b) },
          { svg: renderSpokesSVG(ans ^ (1 << rInt(rng, 0, 7))) },
          { svg: renderSpokesSVG(ans ^ (1 << ((rInt(rng, 0, 7) + 2) % 8))) },
          { svg: renderSpokesSVG((~ans) & 255) },
          { svg: renderSpokesSVG(ans ^ 0b00010001) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 2, kind: 'matrix',
          prompt: '八方向射线叠加：找出每行前两格射线组合成第 3 格的确定布尔运算规则：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '每行满足射线「异或（XOR）」规则：两格共有的方向相互抵消，仅出现一次的方向保留。'
        };
      }
    },

    // 8. L3: 3×3 Torus Shift Wrap + Counter-Moving Accent Dot
    {
      id: 'gf_grid_shift_wrap', tier: 3,
      gen(rng) {
        // Choose 3 black cells in 3x3 that are not rotationally symmetric
        const baseCells = rShuffle(rng, [0, 1, 2, 3, 5, 6, 7, 8]).slice(0, 3);
        const shiftMask = (coords, dr, dc) => {
          let m = 0;
          coords.forEach(idx => {
            const r = mod(Math.floor(idx / 3) + dr, 3);
            const c = mod((idx % 3) + dc, 3);
            m |= (1 << (r * 3 + c));
          });
          return m;
        };
        const a0 = rInt(rng, 0, 8);
        const shiftDot = (idx, dr, dc) => {
          const r = mod(Math.floor(idx / 3) + dr, 3);
          const c = mod((idx % 3) + dc, 3);
          return 1 << (r * 3 + c);
        };
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(renderGrid9SVG(shiftMask(baseCells, r, c), shiftDot(a0, -r, c)));
        }
        const ansB = shiftMask(baseCells, 2, 2);
        const ansA = shiftDot(a0, -2, 2);
        const correct = { svg: renderGrid9SVG(ansB, ansA) };
        const dists = [
          { svg: renderGrid9SVG(shiftMask(baseCells, 2, 1), ansA) },
          { svg: renderGrid9SVG(shiftMask(baseCells, 1, 2), ansA) },
          { svg: renderGrid9SVG(ansB, shiftDot(a0, 2, 2)) },
          { svg: renderGrid9SVG(ansB, shiftDot(a0, -2, 1)) },
          { svg: renderGrid9SVG(shiftMask(baseCells, 0, 2), shiftDot(a0, -2, 0)) },
          { svg: renderGrid9SVG(ansB ^ 1, ansA) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 3, kind: 'matrix',
          prompt: '环面循环移位矩阵：黑色方块群与琥珀圆点分别按不同方向在 3×3 网格内循环平移（越界从对侧穿出）：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '黑色方块群每右移 1 列整体向右循环平移 1 格，每下移 1 行整体向下循环平移 1 格；琥珀圆点每右移 1 列向右移 1 格，但每下移 1 行反而向上循环移 1 格。'
        };
      }
    },

    // 9. L3: Full 3×3 Bidirectional (Row AND Column) 9-Bit XOR
    {
      id: 'gf_grid_bidi_xor', tier: 3,
      gen(rng) {
        const randM = () => {
          let m = 0;
          rShuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, rInt(rng, 3, 5)).forEach(i => { m |= (1 << i); });
          return m;
        };
        let g00, g01, g10, g11, ans;
        for (let tries = 0; tries < 30; tries++) {
          g00 = randM(); g01 = randM(); g10 = randM(); g11 = randM();
          ans = g00 ^ g01 ^ g10 ^ g11;
          const cnt = ans.toString(2).replace(/0/g, '').length;
          if (cnt >= 2 && cnt <= 6 && (g00 ^ g01) !== 0 && (g10 ^ g11) !== 0 && (g00 ^ g10) !== 0 && (g01 ^ g11) !== 0) break;
        }
        const m = [
          [g00, g01, g00 ^ g01],
          [g10, g11, g10 ^ g11],
          [g00 ^ g10, g01 ^ g11, ans]
        ];
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (r * 3 + c < 8) cells.push(renderGrid9SVG(m[r][c]));
        const correct = { svg: renderGrid9SVG(ans) };
        const dists = [
          { svg: renderGrid9SVG(m[2][0] | m[2][1]) },
          { svg: renderGrid9SVG(m[2][0] & m[2][1]) },
          { svg: renderGrid9SVG(ans ^ (1 << 4)) },
          { svg: renderGrid9SVG(ans ^ (1 << 0)) },
          { svg: renderGrid9SVG(ans ^ (1 << 8)) },
          { svg: renderGrid9SVG((~ans) & 511) },
          { svg: renderGrid9SVG(ans ^ (1 << 2)) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 3, kind: 'matrix',
          prompt: '行列双向异或矩阵：每行与每列同时满足严格的九宫格位逻辑运算，请推导出右下角唯一解：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '本矩阵严格满足行列双向 XOR：第 3 格 = 第 1 格 ⊕ 第 2 格（横向、纵向独立验证均得到完全一致的九宫格图案）。'
        };
      }
    },

    // 10. L3: Dual-Hand Independent Clock Angles
    {
      id: 'gf_dual_hand_clock', tier: 3,
      gen(rng) {
        const a0 = rPick(rng, [0, 45, 90, 135, 180]);
        const b0 = rPick(rng, [45, 135, 225, 315]);
        const dcA = rPick(rng, [45, 90]), drA = rPick(rng, [90, 135]);
        const dcB = rPick(rng, [-90, -135]), drB = rPick(rng, [45, -45]);
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(renderDualHandsSVG(a0 + c * dcA + r * drA, b0 + c * dcB + r * drB));
        }
        const ansA = mod(a0 + 2 * dcA + 2 * drA, 360);
        const ansB = mod(b0 + 2 * dcB + 2 * drB, 360);
        const correct = { svg: renderDualHandsSVG(ansA, ansB) };
        const dists = [
          { svg: renderDualHandsSVG(ansA + 45, ansB) },
          { svg: renderDualHandsSVG(ansA, ansB + 45) },
          { svg: renderDualHandsSVG(ansA - 45, ansB) },
          { svg: renderDualHandsSVG(ansA, ansB - 45) },
          { svg: renderDualHandsSVG(ansB, ansA) },
          { svg: renderDualHandsSVG(ansA + 90, ansB + 90) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 3, kind: 'matrix',
          prompt: '双指针独立角位移：长黑针与短琥珀针在行、列上各自以不同角速度旋转，求右下角表盘指针位置：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: `长黑针每列顺时针 +${dcA}°、每行顺时针 +${drA}°；短琥珀针每列逆时针 ${Math.abs(dcB)}°、每行 ${drB > 0 ? '顺时针 +' + drB : '逆时针 ' + Math.abs(drB)}°。`
        };
      }
    },

    // 11. L3: Four-Attribute Coupled Nested Matrix
    {
      id: 'gf_nested_triple', tier: 3,
      gen(rng) {
        const outSh = rShuffle(rng, ['circle', 'square', 'hex']).slice(0, 3);
        const inSh = rShuffle(rng, ['triangle', 'diamond', 'cross']).slice(0, 3);
        const outFi = ['outline', 'striped', 'outline'];
        const render = (oS, oF, iS, dotCorner) => {
          const corners = [[15, 15], [85, 15], [85, 85], [15, 85]];
          const [dx, dy] = corners[mod(dotCorner, 4)];
          return svgCell(
            drawBasicShape(oS, 50, 50, 35, oF) +
            drawBasicShape(iS, 50, 50, 14, 'solid') +
            `<circle cx="${dx}" cy="${dy}" r="5.5" class="iq-accent-fill" />`
          );
        };
        const startC = rInt(rng, 0, 3);
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) {
            cells.push(render(
              outSh[(c + r) % 3],
              ((r + c) % 3 === 1) ? 'striped' : 'outline',
              inSh[(c + 2 * r) % 3],
              startC + c + 2 * r
            ));
          }
        }
        const aO = outSh[1], aF = ((2 + 2) % 3 === 1) ? 'striped' : 'outline', aI = inSh[0], aC = mod(startC + 6, 4);
        const correct = { svg: render(aO, aF, aI, aC) };
        const dists = [
          { svg: render(aO, aF === 'striped' ? 'outline' : 'striped', aI, aC) },
          { svg: render(aO, aF, aI, aC + 1) },
          { svg: render(aO, aF, aI, aC + 2) },
          { svg: render(outSh[0], aF, aI, aC) },
          { svg: render(aO, aF, inSh[1], aC) },
          { svg: render(aO, aF, inSh[2], aC + 3) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 3, kind: 'matrix',
          prompt: '四重耦合矩阵：综合判断「外框形状」「外框纹理」「内核形状」与「四角琥珀圆点」四条独立规则：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '外框与内核各自构成拉丁方；斜纹仅出现在 (行+列)≡1(mod 3) 的副对角线上（右下角为 4≡1，故有斜纹）；四角琥珀点每右移 1 列顺时针跳 1 角、每下移 1 行跳 2 角。'
        };
      }
    },

    // 12. L3: Weighted Two-Color Dot Conservation Algebra
    {
      id: 'gf_parity_conservation', tier: 3,
      gen(rng) {
        // Row rule: black_C3 = black_C1 + black_C2 - 1 (or sum constant), accent_C3 = |accent_C1 - accent_C2| + 1
        // Even cleaner & harder: Value = 2*black + accent is CONSTANT per row, AND black follows Col1 + Col2 = Col3!
        const rows = [
          [[1, 3], [2, 1], [3, 2]],
          [[2, 2], [1, 4], [3, 1]],
          [[1, 4], [3, 2], [4, 1]]
        ];
        // Better: parameterize cleanly! Rule: Row black: C1 + C2 = C3 (in 1..5); Row accent: C1 + C3 = 2 * C2 (arithmetic progression!)
        const pickRow = () => {
          const b1 = rInt(rng, 1, 2), b2 = rInt(rng, 1, 3), b3 = b1 + b2;
          const step = rPick(rng, [-1, 1]);
          const a2 = rInt(rng, 2, 4);
          return [[b1, a2 - step], [b2, a2], [b3, a2 + step]];
        };
        const r0 = pickRow(), r1 = pickRow(), r2 = pickRow();
        const mat = [r0, r1, r2];
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(renderDotAlgebraSVG(mat[r][c][0], mat[r][c][1]));
        }
        const [ansB, ansA] = r2[2];
        const correct = { svg: renderDotAlgebraSVG(ansB, ansA) };
        const dists = [];
        for (let db = -2; db <= 2; db++) {
          for (let da = -2; da <= 2; da++) {
            const nb = ansB + db, na = ansA + da;
            if ((db !== 0 || da !== 0) && nb >= 1 && nb <= 5 && na >= 1 && na <= 5) {
              dists.push({ svg: renderDotAlgebraSVG(nb, na) });
            }
          }
        }
        const packed = buildUniqueOptions(rng, correct, rShuffle(rng, dists), 6);
        return {
          domain: 'gf', tier: 3, kind: 'matrix',
          prompt: '双层数值守恒矩阵：上下两排圆点各自遵循不同的定量运算规律，请推算右下角上下圆点数量：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: `上排黑点每行满足「第 1 列 + 第 2 列 = 第 3 列」（${r2[0][0]} + ${r2[1][0]} = ${ansB}）；下排琥珀点每行构成等差数列（${r2[0][1]} → ${r2[1][1]} → ${ansA}）。`
        };
      }
    },

    // 13. L4: Bidirectional 8-Spoke XOR
    {
      id: 'gf_spoke_bidi_xor', tier: 4,
      gen(rng) {
        const randS = () => {
          let m = 0;
          rShuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7]).slice(0, rInt(rng, 3, 5)).forEach(i => { m |= (1 << i); });
          return m;
        };
        let s00, s01, s10, s11, ans;
        for (let t = 0; t < 30; t++) {
          s00 = randS(); s01 = randS(); s10 = randS(); s11 = randS();
          ans = s00 ^ s01 ^ s10 ^ s11;
          const cnt = ans.toString(2).replace(/0/g, '').length;
          if (cnt >= 3 && cnt <= 5 && (s00 ^ s01) !== 0 && (s10 ^ s11) !== 0 && (s00 ^ s10) !== 0) break;
        }
        const m = [
          [s00, s01, s00 ^ s01],
          [s10, s11, s10 ^ s11],
          [s00 ^ s10, s01 ^ s11, ans]
        ];
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (r * 3 + c < 8) cells.push(renderSpokesSVG(m[r][c]));
        const correct = { svg: renderSpokesSVG(ans) };
        const dists = [
          { svg: renderSpokesSVG(m[2][0] | m[2][1]) },
          { svg: renderSpokesSVG(m[2][0] & m[2][1]) },
          { svg: renderSpokesSVG(ans ^ (1 << 0)) },
          { svg: renderSpokesSVG(ans ^ (1 << 2)) },
          { svg: renderSpokesSVG(ans ^ (1 << 5)) },
          { svg: renderSpokesSVG((~ans) & 255) },
          { svg: renderSpokesSVG(ans ^ (1 << 7)) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 4, kind: 'matrix',
          prompt: '高阶双向辐射异或：矩阵的每一行和每一列都同时满足射线异或运算，选出唯一精确解：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '第 3 行前两格异或（消去重叠方向、保留独有方向）与第 3 列前两格异或完全一致，所有干扰项均存在至少 1 条射线的错漏或误用了并/交集。'
        };
      }
    },

    // 14. L4: Compound 3-Orthogonal-Rule Matrix (Outer Latin + Inner 2×2 XOR + Corner Orbit)
    {
      id: 'gf_compound_quad_xor', tier: 4,
      gen(rng) {
        const sh = rShuffle(rng, ['circle', 'square', 'hex']).slice(0, 3);
        const startCorner = rInt(rng, 0, 3);
        const qRows = [];
        for (let r = 0; r < 3; r++) {
          let a = rInt(rng, 1, 14), b = rInt(rng, 1, 14);
          while ((a ^ b) === 0 || a === b || (a & b) === 0) { a = rInt(rng, 1, 14); b = rInt(rng, 1, 14); }
          qRows.push([a, b, a ^ b]);
        }
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(renderCompoundQuadSVG(sh[(c + r) % 3], qRows[r][c], startCorner + c - r));
        }
        const aS = sh[1], aQ = qRows[2][2], aC = mod(startCorner, 4);
        const correct = { svg: renderCompoundQuadSVG(aS, aQ, aC) };
        const dists = [
          { svg: renderCompoundQuadSVG(aS, qRows[2][0] | qRows[2][1], aC) },
          { svg: renderCompoundQuadSVG(aS, aQ ^ 1, aC) },
          { svg: renderCompoundQuadSVG(aS, aQ, aC + 1) },
          { svg: renderCompoundQuadSVG(sh[0], aQ, aC) },
          { svg: renderCompoundQuadSVG(sh[2], aQ, aC + 2) },
          { svg: renderCompoundQuadSVG(aS, aQ ^ 2, aC + 3) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 4, kind: 'matrix',
          prompt: '高阶三维解耦矩阵：外框形状、内部 2×2 位图以及外角琥珀点三条规则完全独立叠加，求右下角图形：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '① 外框形状为拉丁方；② 内部 2×2 方格满足每行「异或（XOR）」；③ 角落琥珀点每右移 1 列顺时针移动 1 角、每下移 1 行逆时针移动 1 角（主对角线保持原位）。'
        };
      }
    },

    // 15. L4: Dual-Layer Grid (Black = Row XOR, Amber = Torus Shift!)
    {
      id: 'gf_dual_grid_color_xor', tier: 4,
      gen(rng) {
        const randM = () => {
          let m = 0;
          rShuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 3).forEach(i => { m |= (1 << i); });
          return m;
        };
        const bRows = [];
        for (let r = 0; r < 3; r++) {
          let a = randM(), b = randM();
          while ((a ^ b) === 0 || (a & b) === 0) { a = randM(); b = randM(); }
          bRows.push([a, b, a ^ b]);
        }
        const aBase = [rInt(rng, 0, 3), rInt(rng, 5, 8)];
        const shiftA = (dr, dc) => {
          let m = 0;
          aBase.forEach(idx => {
            const rr = mod(Math.floor(idx / 3) + dr, 3);
            const cc = mod((idx % 3) + dc, 3);
            m |= (1 << (rr * 3 + cc));
          });
          return m;
        };
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(renderGrid9SVG(bRows[r][c], shiftA(r, c)));
        }
        const ansB = bRows[2][2], ansA = shiftA(2, 2);
        const correct = { svg: renderGrid9SVG(ansB, ansA) };
        const dists = [
          { svg: renderGrid9SVG(bRows[2][0] | bRows[2][1], ansA) },
          { svg: renderGrid9SVG(ansB, shiftA(2, 1)) },
          { svg: renderGrid9SVG(ansB, shiftA(1, 2)) },
          { svg: renderGrid9SVG(ansB ^ (1 << 4), ansA) },
          { svg: renderGrid9SVG(ansB, shiftA(0, 2)) },
          { svg: renderGrid9SVG(bRows[2][0] & bRows[2][1], ansA) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 4, kind: 'matrix',
          prompt: '双通道九宫格（APM 高阶）：黑色方格图层与琥珀圆点图层互不干扰、各自遵循独立规则，推算右下角：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '分离两个视觉图层：① 黑色方格按行执行「异或（XOR）」运算；② 两个琥珀圆点每右移 1 列向右循环移 1 格、每下移 1 行向下循环移 1 格。'
        };
      }
    },

    // 16. L4: Concentric 3-Layer Independent XOR / Parity Flip
    {
      id: 'gf_ring_parity_flip', tier: 4,
      gen(rng) {
        const outerRows = [
          [1, 0, 1],
          [0, 1, 1],
          [1, 1, 0]
        ];
        const shufOuter = rShuffle(rng, outerRows);
        const midRows = [];
        for (let r = 0; r < 3; r++) {
          let a = rInt(rng, 1, 14), b = rInt(rng, 1, 14);
          while ((a ^ b) === 0 || (a & b) === 0) { a = rInt(rng, 1, 14); b = rInt(rng, 1, 14); }
          midRows.push([a, b, a ^ b]);
        }
        const coreRows = rShuffle(rng, [[1, 1, 0], [1, 0, 1], [0, 1, 1]]);
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(renderConcentricSVG(shufOuter[r][c], midRows[r][c], coreRows[r][c]));
        }
        const aO = shufOuter[2][2], aM = midRows[2][2], aC = coreRows[2][2];
        const correct = { svg: renderConcentricSVG(aO, aM, aC) };
        const dists = [
          { svg: renderConcentricSVG(1 - aO, aM, aC) },
          { svg: renderConcentricSVG(aO, aM, 1 - aC) },
          { svg: renderConcentricSVG(aO, midRows[2][0] | midRows[2][1], aC) },
          { svg: renderConcentricSVG(aO, aM ^ 1, aC) },
          { svg: renderConcentricSVG(1 - aO, aM, 1 - aC) },
          { svg: renderConcentricSVG(aO, aM ^ 2, aC) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 4, kind: 'matrix',
          prompt: '三层同心异或矩阵：外框实/虚线、中层四向短杠、中心菱形实/空心三层结构全部遵循同一布尔逻辑：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '三层结构均按行执行「异或（XOR）」（不同为实/有，相同为虚/空/无）：逐层比对第 3 行前两格的外框、四向短杠与中心菱形即可唯一确定。'
        };
      }
    },

    // 17. L4: 3×3 Grid Row XNOR (Keep Same = Black, Different = White!)
    {
      id: 'gf_grid_xnor_mask', tier: 4,
      gen(rng) {
        const randM = () => {
          let m = 0;
          rShuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, rInt(rng, 4, 5)).forEach(i => { m |= (1 << i); });
          return m;
        };
        const rows = [];
        for (let r = 0; r < 3; r++) {
          let a = randM(), b = randM();
          let xnor = (~(a ^ b)) & 511;
          while (xnor === 0 || xnor === 511 || a === b) { a = randM(); b = randM(); xnor = (~(a ^ b)) & 511; }
          rows.push([a, b, xnor]);
        }
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (r * 3 + c < 8) cells.push(renderGrid9SVG(rows[r][c]));
        const a = rows[2][0], b = rows[2][1], ans = rows[2][2];
        const correct = { svg: renderGrid9SVG(ans) };
        const dists = [
          { svg: renderGrid9SVG(a ^ b) },
          { svg: renderGrid9SVG(a & b) },
          { svg: renderGrid9SVG(a | b) },
          { svg: renderGrid9SVG(ans ^ (1 << 4)) },
          { svg: renderGrid9SVG(ans ^ (1 << 1)) },
          { svg: renderGrid9SVG(ans ^ (1 << 7)) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 4, kind: 'matrix',
          prompt: '逆向逻辑矩阵（同或陷阱）：警惕常见的“去同存异”惯性，仔细观察每行前两格与第 3 格的精确对应关系：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '本矩阵采用「同或（XNOR / 存同去异）」规则：前两格状态完全相同（同黑或同白）的位置在第 3 格变黑，一黑一白的位置变白。'
        };
      }
    },

    // 18. L3: Quadrant Rotation + Border Parity Matrix
    {
      id: 'gf_diagonal_matrix_perm', tier: 3,
      gen(rng) {
        const rotQuadCW = bits => {
          // 0:TL, 1:TR, 2:BL, 3:BR -> CW maps TL->TR, TR->BR, BR->BL, BL->TL
          let o = 0;
          if (bits & 1) o |= 2;
          if (bits & 2) o |= 8;
          if (bits & 8) o |= 4;
          if (bits & 4) o |= 1;
          return o;
        };
        const rotN = (bits, k) => {
          let b = bits;
          for (let i = 0; i < mod(k, 4); i++) b = rotQuadCW(b);
          return b;
        };
        const baseQ = rPick(rng, [0b0011, 0b0101, 0b0111, 0b1011, 0b1101]); // asymmetric 2x2
        const sh = rShuffle(rng, ['square', 'circle', 'hex']);
        const render = (s, q, k) => renderCompoundQuadSVG(s, q, k);
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(render(sh[(c + 2 * r) % 3], rotN(baseQ, c + 2 * r), mod(3 * r + c, 4)));
        }
        const aS = sh[0], aQ = rotN(baseQ, 6), aK = mod(8, 4);
        const correct = { svg: render(aS, aQ, aK) };
        const dists = [
          { svg: render(aS, rotN(baseQ, 5), aK) },
          { svg: render(aS, rotN(baseQ, 7), aK) },
          { svg: render(aS, aQ, aK + 1) },
          { svg: render(sh[1], aQ, aK) },
          { svg: render(sh[2], aQ, aK + 2) },
          { svg: render(aS, rotN(baseQ, 4), aK + 3) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 3, kind: 'matrix',
          prompt: '象限旋转耦合矩阵：内部 2×2 块随行列整体旋转，同时外框形状与外角点按独立周期变化：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '内部 2×2 图案每右移 1 列顺时针转 90°、每下移 1 行转 180°；外框构成拉丁方；外角琥珀点每右移 1 列顺时针进 1 角、每下移 1 行逆时针退 1 角。'
        };
      }
    },

    // ===== L5 CEILING-BREAKER Gf MATRIX BOSSES (No-Hint APM Set II #35-36 Caliber) =====
    // 19. L5: Rotate-90°-CW-Then-XOR 3×3 Bitmask Matrix (C = rot90(A) ⊕ B)
    {
      id: 'gf_l5_rot_xor_grid', tier: 5,
      gen(rng) {
        const rot90 = bits => {
          // (r, c) -> (c, 2 - r)
          let o = 0;
          for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
            if ((bits >> (r * 3 + c)) & 1) o |= (1 << (c * 3 + (2 - r)));
          }
          return o;
        };
        const rot270 = bits => rot90(rot90(rot90(bits)));
        const randM = () => {
          let m = 0;
          rShuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, rInt(rng, 3, 5)).forEach(i => { m |= (1 << i); });
          return m;
        };
        const rows = [];
        for (let r = 0; r < 3; r++) {
          let a = randM(), b = randM(), c = rot90(a) ^ b;
          while (c === 0 || c === 511 || rot90(a) === a || c === (a ^ b) || c === (rot270(a) ^ b)) {
            a = randM(); b = randM(); c = rot90(a) ^ b;
          }
          rows.push([a, b, c]);
        }
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) if (r * 3 + c < 8) cells.push(renderGrid9SVG(rows[r][c]));
        const a = rows[2][0], b = rows[2][1], ans = rows[2][2];
        const correct = { svg: renderGrid9SVG(ans) };
        const dists = [
          { svg: renderGrid9SVG(a ^ b) },            // Trap: pure XOR without rotation
          { svg: renderGrid9SVG(rot270(a) ^ b) },    // Trap: CCW rotation instead of CW
          { svg: renderGrid9SVG(rot90(a ^ b)) },     // Trap: rotate AFTER XOR instead of before
          { svg: renderGrid9SVG(rot90(a) | b) },     // Trap: OR instead of XOR
          { svg: renderGrid9SVG(ans ^ (1 << 0)) },
          { svg: renderGrid9SVG(ans ^ (1 << 4)) },
          { svg: renderGrid9SVG(ans ^ (1 << 8)) },
          { svg: renderGrid9SVG(ans ^ (1 << 2)) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 5, kind: 'matrix',
          prompt: '压轴矩阵推理（无提示）：找出每行隐藏的复合空间与逻辑变换规律，推导出右下角唯一精确图形：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '复合算子规律：每行先将「第 1 格整体顺时针旋转 90°」，再与「第 2 格」按位执行异或（XOR / 去同存异）得到第 3 格（即 C = Rot90(A) ⊕ B）。纯异或、逆时针旋转或先异或后旋转均为陷阱项。'
        };
      }
    },

    // 20. L5: 3-Channel Coupled Non-Linear Matrix (Rot45-Spoke XOR + Core XNOR + Accelerating Orbit)
    {
      id: 'gf_l5_tri_rule_modulo', tier: 5,
      gen(rng) {
        const rot45 = bits => ((bits << 1) & 0xff) | ((bits >> 7) & 1);
        const rot315 = bits => ((bits >> 1) & 0x7f) | ((bits & 1) << 7);
        const randS = () => {
          let m = 0;
          rShuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7]).slice(0, rInt(rng, 3, 4)).forEach(i => { m |= (1 << i); });
          return m;
        };
        const renderBossCell = (spokes, coreSolid, orbitPos) => {
          let s = '<circle cx="50" cy="50" r="36" class="iq-grid-circle" />';
          for (let i = 0; i < 8; i++) {
            if ((spokes >> i) & 1) {
              const a = (i * Math.PI) / 4 - Math.PI / 2;
              s += `<line x1="50" y1="50" x2="${(50 + 34 * Math.cos(a)).toFixed(1)}" y2="${(50 + 34 * Math.sin(a)).toFixed(1)}" class="iq-stroke-bold" />`;
            }
          }
          s += coreSolid
            ? '<polygon points="50,39 61,50 50,61 39,50" class="iq-fill" />'
            : '<polygon points="50,39 61,50 50,61 39,50" class="iq-outline" />';
          const oa = (mod(orbitPos, 8) * Math.PI) / 4 - Math.PI / 2;
          s += `<circle cx="${(50 + 40 * Math.cos(oa)).toFixed(1)}" cy="${(50 + 40 * Math.sin(oa)).toFixed(1)}" r="5.2" class="iq-accent-fill" />`;
          return svgCell(s);
        };

        const spRows = [];
        for (let r = 0; r < 3; r++) {
          let a = randS(), b = randS(), c = rot45(a) ^ b;
          while (c === 0 || c === 255 || c === (a ^ b) || c === (rot315(a) ^ b)) { a = randS(); b = randS(); c = rot45(a) ^ b; }
          spRows.push([a, b, c]);
        }
        const coreRows = rShuffle(rng, [[1, 1, 1], [1, 0, 0], [0, 1, 0]]); // XNOR: same -> solid(1), diff -> outline(0)
        const baseOrb = rInt(rng, 0, 7);
        const orbAt = (r, c) => mod(baseOrb + r * 3 + (c === 0 ? 0 : (c === 1 ? 1 : 3)), 8); // accel col steps: +1, +2!

        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(renderBossCell(spRows[r][c], coreRows[r][c], orbAt(r, c)));
        }
        const aS = spRows[2][2], aC = coreRows[2][2], aO = orbAt(2, 2);
        const correct = { svg: renderBossCell(aS, aC, aO) };
        const dists = [
          { svg: renderBossCell(spRows[2][0] ^ spRows[2][1], aC, aO) },         // forgot 45° rot
          { svg: renderBossCell(aS, 1 - aC, aO) },                               // wrong core parity
          { svg: renderBossCell(aS, aC, mod(baseOrb + 6 + 2, 8)) },              // linear +1,+1 instead of +1,+2!
          { svg: renderBossCell(rot315(spRows[2][0]) ^ spRows[2][1], aC, aO) },  // CCW rot trap
          { svg: renderBossCell(aS ^ 1, aC, aO) },
          { svg: renderBossCell(aS, 1 - aC, mod(aO + 1, 8)) },
          { svg: renderBossCell(aS ^ 4, aC, mod(aO - 1, 8)) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 5, kind: 'matrix',
          prompt: '压轴三通道矩阵（无提示）：同时解耦射线、中心菱形与外圈琥珀点的三套非线性规律，求出右下角图形：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '三条独立高阶规律：① 射线：每行第 1 格顺时针旋转 45° 后与第 2 格异或得第 3 格；② 中心菱形：每行执行同或（前两格状态相同则实心、不同则空心）；③ 外圈琥珀点：每列步长加速（第 1→2 列顺时针 +1 格，第 2→3 列 +2 格），每行 +3 格。'
        };
      }
    },

    // 21. L5: Horizontal-Mirror-Then-XOR Black Grid + Torus Vector-Addition Amber Dot!
    {
      id: 'gf_l5_transpose_overlay', tier: 5,
      gen(rng) {
        const mirrorH = bits => {
          let o = 0;
          for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
            if ((bits >> (r * 3 + c)) & 1) o |= (1 << (r * 3 + (2 - c)));
          }
          return o;
        };
        const mirrorV = bits => {
          let o = 0;
          for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
            if ((bits >> (r * 3 + c)) & 1) o |= (1 << ((2 - r) * 3 + c));
          }
          return o;
        };
        const randM = () => {
          let m = 0;
          rShuffle(rng, [0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, rInt(rng, 3, 4)).forEach(i => { m |= (1 << i); });
          return m;
        };
        const bRows = [], aRows = [];
        for (let r = 0; r < 3; r++) {
          let a = randM(), b = randM(), c = mirrorH(a) ^ b;
          while (c === 0 || c === 511 || mirrorH(a) === a || c === (a ^ b) || c === (mirrorV(a) ^ b)) {
            a = randM(); b = randM(); c = mirrorH(a) ^ b;
          }
          bRows.push([a, b, c]);
          // Amber dot vector addition mod 3 on (row, col): (r1+r2 mod 3, c1+c2 mod 3)
          const r1 = rInt(rng, 0, 2), c1 = rInt(rng, 0, 2);
          const r2 = rInt(rng, 1, 2), c2 = rInt(rng, 1, 2);
          const r3 = (r1 + r2) % 3, c3 = (c1 + c2) % 3;
          aRows.push([1 << (r1 * 3 + c1), 1 << (r2 * 3 + c2), 1 << (r3 * 3 + c3)]);
        }
        const cells = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          if (r * 3 + c < 8) cells.push(renderGrid9SVG(bRows[r][c], aRows[r][c]));
        }
        const a = bRows[2][0], b = bRows[2][1], ansB = bRows[2][2], ansA = aRows[2][2];
        const wrongA1 = 1 << ((Math.log2(ansA) + 1) % 9);
        const wrongA2 = 1 << ((Math.log2(ansA) + 3) % 9);
        const correct = { svg: renderGrid9SVG(ansB, ansA) };
        const dists = [
          { svg: renderGrid9SVG(a ^ b, ansA) },               // pure XOR without mirror
          { svg: renderGrid9SVG(mirrorV(a) ^ b, ansA) },      // vertical mirror trap
          { svg: renderGrid9SVG(ansB, wrongA1) },             // wrong amber dot
          { svg: renderGrid9SVG(ansB, wrongA2) },             // wrong amber dot 2
          { svg: renderGrid9SVG(mirrorH(a) | b, ansA) },      // OR instead of XOR
          { svg: renderGrid9SVG(ansB ^ (1 << 4), ansA) },
          { svg: renderGrid9SVG(ansB ^ (1 << 0), wrongA1) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 6);
        return {
          domain: 'gf', tier: 5, kind: 'matrix',
          prompt: '压轴双图层算子矩阵（无提示）：黑色格与琥珀圆点各自服从隐藏的代数/几何变换规则，选出右下角唯一解：',
          stimulusHtml: renderMatrixHTML(cells),
          options: packed.options, answer: packed.answer,
          explanation: '① 黑色方格：每行先将第 1 格「左右镜像翻转」，再与第 2 格按位异或（XOR）得到第 3 格；② 琥珀圆点：以九宫格行列坐标 (0–2, 0–2) 计，每行满足向量模 3 加法：第 3 格坐标 = (行1+行2 mod 3, 列1+列2 mod 3)。'
        };
      }
    }
  ];

  /* ============================================================
     PART 2 (Gv): EXACT 3D CUBE FOLDER, MULTI-FOLD PAPER & SPATIAL
     ============================================================ */

  // --- 2D Complex Asymmetric Chiral Glyphs ---
  function renderComplexGlyphSVG(variant, rotDeg, flipX, subTrap) {
    let body = '';
    if (variant === 'caliper') {
      body = '<path d="M 28 20 V 78 H 56" class="iq-stroke-bold" />' +
        '<line x1="28" y1="36" x2="66" y2="36" class="iq-stroke-bold" />' +
        `<circle cx="${subTrap ? 42 : 68}" cy="24" r="6" class="iq-accent-fill" />` +
        '<polygon points="62,64 78,64 70,50" class="iq-fill" />';
    } else if (variant === 'keyblade') {
      body = '<path d="M 24 72 L 50 22 L 74 44" class="iq-stroke-bold" />' +
        '<line x1="38" y1="46" x2="72" y2="70" class="iq-stroke-bold" />' +
        `<rect x="${subTrap ? 20 : 60}" y="20" width="11" height="11" class="iq-accent-fill" />` +
        '<circle cx="34" cy="74" r="5.5" class="iq-fill" />';
    } else if (variant === 'steparm') {
      body = '<path d="M 24 26 H 54 V 54 H 78 V 78" class="iq-stroke-bold" />' +
        '<line x1="54" y1="54" x2="26" y2="74" class="iq-stroke-bold" />' +
        `<polygon points="68,20 79,34 57,34" class="${subTrap ? 'iq-outline' : 'iq-accent-fill'}" />` +
        '<circle cx="30" cy="44" r="5.5" class="iq-fill" />';
    } else {
      body = '<path d="M 30 78 V 24 H 66 L 52 46 H 74" class="iq-stroke-bold" />' +
        `<circle cx="${subTrap ? 70 : 44}" cy="66" r="6" class="iq-accent-fill" />` +
        '<rect x="64" y="64" width="11" height="11" class="iq-fill" />';
    }
    const tx = flipX
      ? `translate(50 50) rotate(${rotDeg}) scale(-1 1) translate(-50 -50)`
      : `rotate(${rotDeg} 50 50)`;
    return svgCell(`<g transform="${tx}">${body}</g>`, 'iq-spatial-svg');
  }

  // --- Exact Multi-Fold Geometric Reflection Engine ---
  function reflectPoint(x, y, axis) {
    if (axis === 'v') return [100 - x, y];
    if (axis === 'h') return [x, 100 - y];
    if (axis === 'd1') return [y, x]; // y = x (TL to BR)
    return [100 - y, 100 - x]; // d2: x + y = 100 (TR to BL)
  }

  function unfoldHoles(seedHoles, foldSeq) {
    // foldSeq: ordered list of folds performed; unfold in reverse order
    let pts = seedHoles.map(h => ({ x: h[0], y: h[1], shape: h[2] }));
    for (let i = foldSeq.length - 1; i >= 0; i--) {
      const axis = foldSeq[i];
      const next = pts.slice();
      pts.forEach(p => {
        const [rx, ry] = reflectPoint(p.x, p.y, axis);
        if (!next.some(q => Math.hypot(q.x - rx, q.y - ry) < 2 && q.shape === p.shape)) {
          next.push({ x: rx, y: ry, shape: p.shape });
        }
      });
      pts = next;
    }
    return pts;
  }

  function renderFoldSheetSVG(holes, foldAxes, shadedRegionPath) {
    let s = '<rect x="10" y="10" width="80" height="80" class="iq-outline" />';
    if (shadedRegionPath) s += `<path d="${shadedRegionPath}" class="iq-stripe" />`;
    foldAxes.forEach(ax => {
      if (ax === 'v') s += '<line x1="50" y1="10" x2="50" y2="90" class="iq-fold-line" />';
      if (ax === 'h') s += '<line x1="10" y1="50" x2="90" y2="50" class="iq-fold-line" />';
      if (ax === 'd1') s += '<line x1="10" y1="10" x2="90" y2="90" class="iq-fold-line" />';
      if (ax === 'd2') s += '<line x1="90" y1="10" x2="10" y2="90" class="iq-fold-line" />';
    });
    holes.forEach(h => {
      const x = h.x, y = h.y, sh = h.shape;
      if (sh === 'dot') s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.6" class="iq-fill" />`;
      else if (sh === 'sq') s += `<rect x="${(x - 4.2).toFixed(1)}" y="${(y - 4.2).toFixed(1)}" width="8.4" height="8.4" class="iq-accent-fill" />`;
      else s += `<polygon points="${x.toFixed(1)},${(y - 5.2).toFixed(1)} ${(x + 4.8).toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${(y + 5.2).toFixed(1)} ${(x - 4.8).toFixed(1)},${y.toFixed(1)}" class="iq-accent-fill" />`;
    });
    return svgCell(s, 'iq-spatial-svg');
  }

  // --- Exact 3D Rigid-Body Cube Net Folder & Isometric Projector ---
  const vNeg = v => [-v[0], -v[1], -v[2]];
  const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const vScale = (v, s) => [v[0] * s, v[1] * s, v[2] * s];
  const vKey = v => v.join(',');

  // Fold a 2D net of 6 cells: [{gx, gy, glyph}]
  // Local SVG coords on each 2D cell: +u = East (+gx), +v = South (+gy)
  // World 3D coords (right-handed): +x = East, +y = North, +z = Up (outward toward viewer)
  // Root face lies on +z with N=(0,0,1), E=(1,0,0), S=(0,-1,0).
  function foldCubeNet3D(netCells) {
    const map = new Map();
    netCells.forEach(c => map.set(`${c.gx},${c.gy}`, c));
    const root = netCells[0];
    const visited = new Map();
    const queue = [{ cell: root, N: [0, 0, 1], E: [1, 0, 0], S: [0, -1, 0] }];
    visited.set(`${root.gx},${root.gy}`, queue[0]);

    const dirs = [
      { dx: 1, dy: 0, step: (N, E, S) => ({ N: E, E: vNeg(N), S }) },
      { dx: -1, dy: 0, step: (N, E, S) => ({ N: vNeg(E), E: N, S }) },
      { dx: 0, dy: 1, step: (N, E, S) => ({ N: S, E, S: vNeg(N) }) },
      { dx: 0, dy: -1, step: (N, E, S) => ({ N: vNeg(S), E, S: N }) }
    ];

    const folded = [];
    while (queue.length) {
      const cur = queue.shift();
      folded.push({ glyph: cur.cell.glyph, N: cur.N, E: cur.E, S: cur.S });
      dirs.forEach(d => {
        const nk = `${cur.cell.gx + d.dx},${cur.cell.gy + d.dy}`;
        if (map.has(nk) && !visited.has(nk)) {
          const nextFrame = d.step(cur.N, cur.E, cur.S);
          const item = { cell: map.get(nk), ...nextFrame };
          visited.set(nk, item);
          queue.push(item);
        }
      });
    }
    return folded; // 6 faces with exact (N, E, S)
  }

  // Generate all 24 proper 3D cube rotation matrices (det = +1)
  function buildCubeRotations() {
    const axes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const rots = [];
    axes.forEach(rx => {
      axes.forEach(ry => {
        if (dot(rx, ry) === 0) rots.push([rx, ry, cross(rx, ry)]);
      });
    });
    return rots;
  }
  const CUBE_ROTS = buildCubeRotations();
  function applyMat(R, v) {
    return [
      R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
      R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
      R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]
    ];
  }

  // Orthographic isometric projection of cube [-1, 1]^3 viewed from (+1, +1, +1):
  // Visible faces have outward normals: Top = (0,0,1), FrontLeft = (1,0,0), FrontRight = (0,1,0)
  function isoProj(p) {
    return [50 + (p[1] - p[0]) * 17.32, 50 + (p[0] + p[1]) * 10 - p[2] * 20];
  }

  // Project a 2D polygon/line/circle-approx in face local coords (u, v) in [-1, 1]^2
  function projectFacePoly(pts2d, N, E, S, cls) {
    const sp = pts2d.map(([u, v]) => {
      const p3 = vAdd(N, vAdd(vScale(E, u), vScale(S, v)));
      const [sx, sy] = isoProj(p3);
      return `${sx.toFixed(1)},${sy.toFixed(1)}`;
    }).join(' ');
    return `<polygon points="${sp}" class="${cls}" />`;
  }

  function renderGlyphOn3DFace(glyph, N, E, S) {
    // Rotate local (u, v) by glyph.dir * 90 deg CW in face plane
    let e = E, s = S;
    for (let k = 0; k < mod(glyph.dir || 0, 4); k++) {
      // 90° CW in SVG (u->right, v->down): (u, v) -> (-v, u), so newE = s, newS = -e
      const ne = s;
      const ns = vNeg(e);
      e = ne; s = ns;
    }
    const t = glyph.type;
    if (t === 'arrow') {
      // Pointing UP (-v): shaft + big arrowhead
      return projectFacePoly([[0, -0.62], [0.42, -0.05], [0.16, -0.05], [0.16, 0.56], [-0.16, 0.56], [-0.16, -0.05], [-0.42, -0.05]], N, e, s, 'iq-accent-fill');
    }
    if (t === 'halfTri') {
      // Half diagonal solid triangle (TL-TR-BL)
      return projectFacePoly([[-0.76, -0.76], [0.76, -0.76], [-0.76, 0.76]], N, e, s, 'iq-fill');
    }
    if (t === 'lshape') {
      // Asymmetric L-bar
      return projectFacePoly([[-0.5, -0.6], [-0.14, -0.6], [-0.14, 0.24], [0.55, 0.24], [0.55, 0.6], [-0.5, 0.6]], N, e, s, 'iq-fill');
    }
    if (t === 'barDot') {
      // Top horizontal bar + bottom-right accent square
      return projectFacePoly([[-0.6, -0.56], [0.6, -0.56], [0.6, -0.26], [-0.6, -0.26]], N, e, s, 'iq-fill') +
        projectFacePoly([[0.12, 0.12], [0.58, 0.12], [0.58, 0.58], [0.12, 0.58]], N, e, s, 'iq-accent-fill');
    }
    if (t === 'diamond') {
      return projectFacePoly([[0, -0.58], [0.54, 0], [0, 0.58], [-0.54, 0]], N, e, s, 'iq-fill');
    }
    if (t === 'ring') {
      const oct = [];
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        oct.push([0.52 * Math.cos(a), 0.52 * Math.sin(a)]);
      }
      return projectFacePoly(oct, N, e, s, 'iq-accent-outline');
    }
    // 'cornerDot': single square in TL quadrant
    return projectFacePoly([[-0.58, -0.58], [-0.04, -0.58], [-0.04, -0.04], [-0.58, -0.04]], N, e, s, 'iq-accent-fill') +
      projectFacePoly([[0.06, 0.06], [0.56, 0.06], [0.56, 0.56], [0.06, 0.56]], N, e, s, 'iq-outline');
  }

  function renderFoldedCubeIsoSVG(foldedFaces, rotMatrix) {
    const rotated = foldedFaces.map(f => ({
      glyph: f.glyph,
      N: applyMat(rotMatrix, f.N),
      E: applyMat(rotMatrix, f.E),
      S: applyMat(rotMatrix, f.S)
    }));
    const findFace = targetN => rotated.find(f => vKey(f.N) === vKey(targetN));
    const fTop = findFace([0, 0, 1]);
    const fLeft = findFace([1, 0, 0]);
    const fRight = findFace([0, 1, 0]);

    let s = '';
    s += '<polygon points="50,10 84.6,30 50,50 15.4,30" class="iq-cube-top" />';
    s += '<polygon points="15.4,30 50,50 50,90 15.4,70" class="iq-cube-left" />';
    s += '<polygon points="50,50 84.6,30 84.6,70 50,90" class="iq-cube-right" />';
    if (fTop) s += renderGlyphOn3DFace(fTop.glyph, fTop.N, fTop.E, fTop.S);
    if (fLeft) s += renderGlyphOn3DFace(fLeft.glyph, fLeft.N, fLeft.E, fLeft.S);
    if (fRight) s += renderGlyphOn3DFace(fRight.glyph, fRight.N, fRight.E, fRight.S);
    return svgCell(s, 'iq-spatial-svg');
  }

  function renderNet2DSVG(netCells) {
    const xs = netCells.map(c => c.gx), ys = netCells.map(c => c.gy);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const cols = maxX - minX + 1, rows = maxY - minY + 1;
    const cellSz = 42, pad = 10;
    const W = cols * cellSz + pad * 2, H = rows * cellSz + pad * 2;

    let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="iq-net-svg" aria-hidden="true">`;
    netCells.forEach(c => {
      const x = pad + (c.gx - minX) * cellSz;
      const y = pad + (c.gy - minY) * cellSz;
      const cx = x + cellSz / 2, cy = y + cellSz / 2, sc = cellSz / 2;
      out += `<rect x="${x}" y="${y}" width="${cellSz}" height="${cellSz}" class="iq-net-face" />`;
      // Reuse exact same glyph geometry in 2D!
      const rot = mod(c.glyph.dir || 0, 4) * 90;
      const g = c.glyph.type;
      const poly2d = (pts, cls) => `<polygon points="${pts.map(([u, v]) => `${(cx + u * sc).toFixed(1)},${(cy + v * sc).toFixed(1)}`).join(' ')}" class="${cls}" />`;
      let inner = '';
      if (g === 'arrow') inner = poly2d([[0, -0.62], [0.42, -0.05], [0.16, -0.05], [0.16, 0.56], [-0.16, 0.56], [-0.16, -0.05], [-0.42, -0.05]], 'iq-accent-fill');
      else if (g === 'halfTri') inner = poly2d([[-0.76, -0.76], [0.76, -0.76], [-0.76, 0.76]], 'iq-fill');
      else if (g === 'lshape') inner = poly2d([[-0.5, -0.6], [-0.14, -0.6], [-0.14, 0.24], [0.55, 0.24], [0.55, 0.6], [-0.5, 0.6]], 'iq-fill');
      else if (g === 'barDot') inner = poly2d([[-0.6, -0.56], [0.6, -0.56], [0.6, -0.26], [-0.6, -0.26]], 'iq-fill') + poly2d([[0.12, 0.12], [0.58, 0.12], [0.58, 0.58], [0.12, 0.58]], 'iq-accent-fill');
      else if (g === 'diamond') inner = poly2d([[0, -0.58], [0.54, 0], [0, 0.58], [-0.54, 0]], 'iq-fill');
      else if (g === 'ring') inner = `<circle cx="${cx}" cy="${cy}" r="${(sc * 0.5).toFixed(1)}" class="iq-accent-outline" />`;
      else inner = poly2d([[-0.58, -0.58], [-0.04, -0.58], [-0.04, -0.04], [-0.58, -0.04]], 'iq-accent-fill') + poly2d([[0.06, 0.06], [0.56, 0.06], [0.56, 0.56], [0.06, 0.56]], 'iq-outline');
      out += `<g transform="rotate(${rot} ${cx} ${cy})">${inner}</g>`;
    });
    out += '</svg>';
    return out;
  }

  // 4 distinct valid 3D cube net topologies (Cross, T-net, Z-net, Staircase-net!)
  const CUBE_NET_SHAPES = {
    cross: [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [1, 3]],
    tnet:  [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2], [1, 3]],
    znet:  [[0, 0], [1, 0], [1, 1], [1, 2], [2, 2], [2, 3]],
    stair: [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2]]
  };

  function makeRandomCubeNet(rng, topoKey) {
    const coords = CUBE_NET_SHAPES[topoKey];
    const types = rShuffle(rng, ['arrow', 'halfTri', 'lshape', 'barDot', 'diamond', 'cornerDot']);
    return coords.map(([gx, gy], i) => ({
      gx, gy,
      glyph: { type: types[i], dir: rInt(rng, 0, 3) }
    }));
  }

  // --- 3D Isometric Stacked Unit Cubes ---
  function renderBlockStackSVG(grid) {
    const N = grid.length;
    const dx = N === 4 ? 17 : 21;
    const dy = N === 4 ? 10 : 12;
    const dz = N === 4 ? 18 : 21;
    const ox = 110, oy = N === 4 ? 90 : 88;
    const cubes = [];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const h = grid[r][c];
        for (let z = 0; z < h; z++) cubes.push({ r, c, z });
      }
    }
    cubes.sort((a, b) => (a.r + a.c - (b.r + b.c)) || (a.z - b.z));
    let out = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 170" class="iq-net-svg" aria-hidden="true">';
    cubes.forEach(({ r, c, z }) => {
      const cx = ox + (c - r) * dx;
      const cy = oy + (c + r) * dy - z * dz;
      const top = `${cx},${cy - dz} ${cx + dx},${cy + dy - dz} ${cx},${cy + 2 * dy - dz} ${cx - dx},${cy + dy - dz}`;
      const left = `${cx - dx},${cy + dy - dz} ${cx},${cy + 2 * dy - dz} ${cx},${cy + 2 * dy} ${cx - dx},${cy + dy}`;
      const right = `${cx},${cy + 2 * dy - dz} ${cx + dx},${cy + dy - dz} ${cx + dx},${cy + dy} ${cx},${cy + 2 * dy}`;
      out += `<polygon points="${top}" class="iq-cube-top" />`;
      out += `<polygon points="${left}" class="iq-cube-left" />`;
      out += `<polygon points="${right}" class="iq-cube-right" />`;
    });
    out += '</svg>';
    return out;
  }

  function rotateGridCW(grid) {
    const N = grid.length;
    const out = Array.from({ length: N }, () => Array(N).fill(0));
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) out[c][N - 1 - r] = grid[r][c];
    return out;
  }
  function mirrorGridH(grid) {
    return grid.map(row => row.slice().reverse());
  }

  const GV_ARCHETYPES = [
    // 1. L1: Oblique 2D Rotation vs 3 Mirror/Sub-Feature Traps
    {
      id: 'gv_oblique_rot', tier: 1,
      gen(rng) {
        const v = rPick(rng, ['caliper', 'keyblade', 'steparm', 'anchor']);
        const ang = rPick(rng, [135, 225, 315]);
        const correct = { svg: renderComplexGlyphSVG(v, ang, false, false) };
        const dists = [
          { svg: renderComplexGlyphSVG(v, ang, true, false) },
          { svg: renderComplexGlyphSVG(v, mod(ang + 90, 360), true, false) },
          { svg: renderComplexGlyphSVG(v, ang, false, true) },
          { svg: renderComplexGlyphSVG(v, mod(ang + 180, 360), true, false) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 4);
        return {
          domain: 'gv', tier: 1, kind: 'spatial',
          prompt: `将左侧复合图形在平面内顺时针旋转 ${ang}°（不可翻面且局部标记位置不变），选出唯一完全重合的选项：`,
          stimulusHtml: `<div class="iq-spatial-ref">${renderComplexGlyphSVG(v, 0, false, false)}</div>`,
          options: packed.options, answer: packed.answer,
          explanation: `顺时针旋转 ${ang}° 后所有局部标记与主骨架的相对手性必须保持一致；其余干扰项分别做了镜面翻转或局部特征错位。`
        };
      }
    },

    // 2. L2: Chiral Odd-One-Out at Oblique Angles
    {
      id: 'gv_chiral_odd', tier: 2,
      gen(rng) {
        const v = rPick(rng, ['caliper', 'keyblade', 'steparm', 'anchor']);
        const angs = rShuffle(rng, [45, 135, 225, 315]);
        const correct = { svg: renderComplexGlyphSVG(v, angs[0], true, false) };
        const dists = [
          { svg: renderComplexGlyphSVG(v, angs[1], false, false) },
          { svg: renderComplexGlyphSVG(v, angs[2], false, false) },
          { svg: renderComplexGlyphSVG(v, angs[3], false, false) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 4);
        return {
          domain: 'gv', tier: 2, kind: 'spatial',
          prompt: '以下四个斜向摆放的图形中，有三个可以通过平面旋转完全重合，请找出唯一经过「镜面翻转」的那一个：',
          stimulusHtml: '',
          options: packed.options, answer: packed.answer,
          explanation: '以主折角为参考建立局部坐标系，可发现其余三项的琥珀色标记均处于同一侧手性，只有正解项被镜面翻转到了对侧。'
        };
      }
    },

    // 3. L2: Double Orthogonal Fold + Asymmetric Multi-Shape Punch
    {
      id: 'gv_fold_2_ortho', tier: 2,
      gen(rng) {
        const p1 = [rInt(rng, 58, 66), rInt(rng, 58, 66), 'dot'];
        const p2 = [rInt(rng, 75, 82), rInt(rng, 58, 64), 'sq'];
        const p3 = [rInt(rng, 60, 66), rInt(rng, 76, 82), 'dia'];
        const seeds = [p1, p2, p3];
        const ansPts = unfoldHoles(seeds, ['v', 'h']);
        const wrong1 = unfoldHoles([[p1[0], p1[1], 'dot'], [p3[0], p3[1], 'sq'], [p2[0], p2[1], 'dia']], ['v', 'h']);
        const wrong2 = unfoldHoles(seeds, ['v']);
        const wrong3 = unfoldHoles([[p1[0], p1[1], 'dot'], [p2[0], p2[1], 'sq'], [p3[0], p3[1], 'dia']], ['d1', 'h']);
        const packed = buildUniqueOptions(
          rng,
          { svg: renderFoldSheetSVG(ansPts, ['v', 'h']) },
          [
            { svg: renderFoldSheetSVG(wrong1, ['v', 'h']) },
            { svg: renderFoldSheetSVG(wrong2, ['v', 'h']) },
            { svg: renderFoldSheetSVG(wrong3, ['v', 'h']) }
          ],
          4
        );
        return {
          domain: 'gv', tier: 2, kind: 'spatial',
          prompt: '将正方形纸先左右对折、再上下对折至右下 1/4 象限（阴影区），按下图打出 3 个不同形状的孔，完全展开后图案为：',
          stimulusHtml: `<div class="iq-spatial-ref">${renderFoldSheetSVG(seeds.map(h => ({ x: h[0], y: h[1], shape: h[2] })), ['v', 'h'], 'M 50 50 H 90 V 90 H 50 Z')}</div>`,
          options: packed.options, answer: packed.answer,
          explanation: '依次关于水平中线与竖直中线做四象限镜面展开：靠近外右边线的方块与靠近底边线的菱形位置不可互换，展开后各形成 4 个对称孔位。'
        };
      }
    },

    // 4. L3: Diagonal 45° Fold + Orthogonal Fold (Super Tricky Reflection!)
    {
      id: 'gv_fold_diag', tier: 3,
      gen(rng) {
        // Fold 1: along main diagonal d1 (y=x) -> upper-right triangle (x >= y)
        // Fold 2: along anti-diagonal d2 (x+y=100) -> right quarter triangle (x >= y and x+y >= 100)
        // Punch 2 asymmetric holes inside right quarter triangle!
        const p1 = [72, 42, 'dot']; // closer to top-right side
        const p2 = [82, 58, 'sq'];  // closer to bottom-right edge
        const seeds = [p1, p2];
        const ansPts = unfoldHoles(seeds, ['d1', 'd2']);
        const w1 = unfoldHoles(seeds, ['v', 'h']); // common misconception: orthogonal symmetry!
        const w2 = unfoldHoles([[72, 58, 'dot'], [82, 42, 'sq']], ['d1', 'd2']); // swapped y-side
        const w3 = unfoldHoles(seeds, ['d1']); // missed 2nd fold
        const packed = buildUniqueOptions(
          rng,
          { svg: renderFoldSheetSVG(ansPts, ['d1', 'd2']) },
          [
            { svg: renderFoldSheetSVG(w1, ['d1', 'd2']) },
            { svg: renderFoldSheetSVG(w2, ['d1', 'd2']) },
            { svg: renderFoldSheetSVG(w3, ['d1', 'd2']) }
          ],
          4
        );
        return {
          domain: 'gv', tier: 3, kind: 'spatial',
          prompt: '高阶斜轴折纸：将正方形纸先后沿两条对角线折叠至右侧 1/4 等腰直角三角形（阴影区），在图中位置打孔，完全展开后图案为：',
          stimulusHtml: `<div class="iq-spatial-ref">${renderFoldSheetSVG(seeds.map(h => ({ x: h[0], y: h[1], shape: h[2] })), ['d1', 'd2'], 'M 50 50 L 90 10 L 90 90 Z')}</div>`,
          options: packed.options, answer: packed.answer,
          explanation: '沿两条对角线逆序展开：每次折叠都关于 45° 斜线做镜像反射（x 与 y 交换），原靠近上方斜边的圆孔会先跨副对角线映到上方、再跨主对角线映到左侧与下方，切忌误用水平/竖直对称。'
        };
      }
    },

    // 5. L4: Triple Fold (Horizontal + Vertical + Diagonal -> 8-Fold Symmetry!)
    {
      id: 'gv_fold_triple_8', tier: 4,
      gen(rng) {
        // Quadrant IV (x>=50, y>=50) folded along d1 (y=x) -> upper triangle of Q4 (x >= y >= 50)
        const p1 = [78, 57, 'dot'];
        const p2 = [64, 54, 'sq'];
        const seeds = [p1, p2];
        const ansPts = unfoldHoles(seeds, ['v', 'h', 'd1']);
        const w1 = unfoldHoles(seeds, ['v', 'h']); // forgot diagonal fold (only 4 copies)
        const w2 = unfoldHoles([[57, 78, 'dot'], [64, 54, 'sq']], ['v', 'h']); // partial wrong reflection
        const w3 = unfoldHoles([[78, 57, 'sq'], [64, 54, 'dot']], ['v', 'h', 'd1']); // swapped shapes
        const packed = buildUniqueOptions(
          rng,
          { svg: renderFoldSheetSVG(ansPts, ['v', 'h', 'd1']) },
          [
            { svg: renderFoldSheetSVG(w1, ['v', 'h', 'd1']) },
            { svg: renderFoldSheetSVG(w2, ['v', 'h', 'd1']) },
            { svg: renderFoldSheetSVG(w3, ['v', 'h', 'd1']) }
          ],
          4
        );
        return {
          domain: 'gv', tier: 4, kind: 'spatial',
          prompt: '三重折纸（八重对称）：正方形纸经左右对折、上下对折后再沿对角线对折至阴影 1/8 三角区并打孔，完全展开后的图案为：',
          stimulusHtml: `<div class="iq-spatial-ref">${renderFoldSheetSVG(seeds.map(h => ({ x: h[0], y: h[1], shape: h[2] })), ['v', 'h', 'd1'], 'M 50 50 H 90 V 90 Z')}</div>`,
          options: packed.options, answer: packed.answer,
          explanation: '三次折叠共叠加 8 层纸，每个非折痕上的孔都会展开为 8 个八重对称孔位：先沿对角线展开成右下象限内的 4 孔，再沿水平与竖直中线展开到全部 4 个象限。'
        };
      }
    },

    // 6. L2: 3D Cross Cube Net — Find IMPOSSIBLE Cube (Opposite/Chirality)
    {
      id: 'gv_cube_cross_impossible', tier: 2,
      gen(rng) {
        const net = makeRandomCubeNet(rng, 'cross');
        const folded = foldCubeNet3D(net);
        const rots = rShuffle(rng, CUBE_ROTS);
        // Valid 3 distinct corner views
        const validViews = [];
        const usedSets = new Set();
        for (let i = 0; i < rots.length && validViews.length < 3; i++) {
          const R = rots[i];
          const vis = folded.filter(f => {
            const rn = applyMat(R, f.N);
            return (rn[0] === 1 && rn[1] === 0 && rn[2] === 0) || (rn[0] === 0 && rn[1] === 1 && rn[2] === 0) || (rn[0] === 0 && rn[1] === 0 && rn[2] === 1);
          }).map(f => f.glyph.type).sort().join(',');
          if (!usedSets.has(vis)) {
            usedSets.add(vis);
            validViews.push(renderFoldedCubeIsoSVG(folded, R));
          }
        }
        // Construct GUARANTEED IMPOSSIBLE view: mirror the 3D cube (swap E/S chirality or swap two opposite faces!)
        const badFolded = folded.map(f => ({
          glyph: f.glyph,
          N: [f.N[1], f.N[0], f.N[2]], // reflection det = -1 (impossible chirality!)
          E: [f.E[1], f.E[0], f.E[2]],
          S: [f.S[1], f.S[0], f.S[2]]
        }));
        const badSvg = renderFoldedCubeIsoSVG(badFolded, rots[0]);
        const packed = buildUniqueOptions(rng, { svg: badSvg }, validViews.map(svg => ({ svg })), 4);
        return {
          domain: 'gv', tier: 2, kind: 'spatial',
          prompt: '三维正方体展开图（十字型）：将展开图折成图案朝外的正方体，以下哪一个立体图「绝对不可能」折出？',
          stimulusHtml: `<div class="iq-spatial-ref is-wide">${renderNet2DSVG(net)}</div>`,
          options: packed.options, answer: packed.answer,
          explanation: '其余三项均严格符合展开图的相邻拓扑、公共顶点手性及各面图案朝向；唯一错误项为三维镜面反转手性（左右面位置互换），无法在三维空间中折出。'
        };
      }
    },

    // 7. L3: 3D T-Net Cube — Find the ONLY VALID Cube (Orientation + Chirality Trap!)
    {
      id: 'gv_cube_tnet_valid', tier: 3,
      gen(rng) {
        const net = makeRandomCubeNet(rng, 'tnet');
        const folded = foldCubeNet3D(net);
        const R = rPick(rng, CUBE_ROTS);
        const validSvg = renderFoldedCubeIsoSVG(folded, R);
        // Distractor 1: Mirror chirality (det = -1)
        const dMirror = renderFoldedCubeIsoSVG(folded.map(f => ({
          glyph: f.glyph,
          N: [f.N[1], f.N[0], f.N[2]],
          E: [f.E[1], f.E[0], f.E[2]],
          S: [f.S[1], f.S[0], f.S[2]]
        })), R);
        // Distractor 2: Rotate one visible directional face by 180° in-place!
        const visIdx = folded.findIndex(f => {
          const rn = applyMat(R, f.N);
          const isVis = (rn[0] === 1 && rn[1] === 0 && rn[2] === 0) || (rn[0] === 0 && rn[1] === 1 && rn[2] === 0) || (rn[0] === 0 && rn[1] === 0 && rn[2] === 1);
          return isVis && f.glyph.type !== 'diamond';
        });
        const rotFace = (idx, delta) => folded.map((f, i) => i === idx ? ({ ...f, glyph: { ...f.glyph, dir: mod(f.glyph.dir + delta, 4) } }) : f);
        const dRot90 = renderFoldedCubeIsoSVG(rotFace(visIdx >= 0 ? visIdx : 0, 1), R);
        const dRot180 = renderFoldedCubeIsoSVG(rotFace(visIdx >= 0 ? visIdx : 0, 2), R);
        // Distractor 3: Opposite faces adjacent (swap face at +Z with face at -Z)
        const dOpp = renderFoldedCubeIsoSVG(folded.map(f => {
          const rn = applyMat(R, f.N);
          if (vKey(rn) === '0,0,-1') {
            const topF = folded.find(x => vKey(applyMat(R, x.N)) === '0,0,1');
            return { ...f, N: topF.N, E: topF.E, S: topF.S };
          }
          if (vKey(rn) === '0,0,1') {
            const botF = folded.find(x => vKey(applyMat(R, x.N)) === '0,0,-1');
            return { ...f, N: botF.N, E: botF.E, S: botF.S };
          }
          return f;
        }), R);
        const packed = buildUniqueOptions(rng, { svg: validSvg }, [{ svg: dMirror }, { svg: dRot90 }, { svg: dRot180 }, { svg: dOpp }], 4);
        return {
          domain: 'gv', tier: 3, kind: 'spatial',
          prompt: '高阶三维折叠（T 型展开图）：精确追踪相邻面的手性与图形朝向，选出唯一正确折出的正方体：',
          stimulusHtml: `<div class="iq-spatial-ref is-wide">${renderNet2DSVG(net)}</div>`,
          options: packed.options, answer: packed.answer,
          explanation: '将 T 型展开图向内折合（图案朝外）并核对三个可见面在公共顶点处的顺逆时针顺序与箭头/拐角指向：干扰项分别存在镜像手性错误或单面图案旋转 90°/180° 错误。'
        };
      }
    },

    // 8. L4: 3D Z-Net Cube — Exact Orientation & Chirality Verification
    {
      id: 'gv_cube_znet_valid', tier: 4,
      gen(rng) {
        const net = makeRandomCubeNet(rng, 'znet');
        const folded = foldCubeNet3D(net);
        const R = rPick(rng, CUBE_ROTS);
        const validSvg = renderFoldedCubeIsoSVG(folded, R);
        const visIndices = folded.map((f, i) => {
          const rn = applyMat(R, f.N);
          const isVis = (rn[0] === 1 && rn[1] === 0 && rn[2] === 0) || (rn[0] === 0 && rn[1] === 1 && rn[2] === 0) || (rn[0] === 0 && rn[1] === 0 && rn[2] === 1);
          return (isVis && f.glyph.type !== 'diamond') ? i : -1;
        }).filter(i => i >= 0);
        const rotFace = (idx, delta) => folded.map((f, i) => i === idx ? ({ ...f, glyph: { ...f.glyph, dir: mod(f.glyph.dir + delta, 4) } }) : f);
        const d1 = renderFoldedCubeIsoSVG(rotFace(visIndices[0] ?? 0, 1), R);
        const d2 = renderFoldedCubeIsoSVG(rotFace(visIndices[0] ?? 0, 2), R);
        const d3 = renderFoldedCubeIsoSVG(rotFace(visIndices[1] ?? (visIndices[0] ?? 1), 3), R);
        const d4 = renderFoldedCubeIsoSVG(folded.map(f => ({
          glyph: f.glyph, N: [f.N[1], f.N[0], f.N[2]], E: [f.E[1], f.E[0], f.E[2]], S: [f.S[1], f.S[0], f.S[2]]
        })), R);
        const packed = buildUniqueOptions(rng, { svg: validSvg }, [{ svg: d1 }, { svg: d2 }, { svg: d3 }, { svg: d4 }], 4);
        return {
          domain: 'gv', tier: 4, kind: 'spatial',
          prompt: '高阶三维空间拓扑（Z 型展开图）：严格追踪跨折痕旋转 90° 后的图形朝向，找出唯一正确的立体视图：',
          stimulusHtml: `<div class="iq-spatial-ref is-wide">${renderNet2DSVG(net)}</div>`,
          options: packed.options, answer: packed.answer,
          explanation: 'Z 型展开图折叠时相邻面会沿斜向接缝旋转贴合；逐一检验三个可见面指向公共棱边的精确朝向，三个干扰项均存在至少一个面的旋转偏差或手性镜像错误。'
        };
      }
    },

    // 9. L4: 3D Staircase-Net Cube (Hardest 11-net family!)
    {
      id: 'gv_cube_stair_valid', tier: 4,
      gen(rng) {
        const net = makeRandomCubeNet(rng, 'stair');
        const folded = foldCubeNet3D(net);
        const R = rPick(rng, CUBE_ROTS);
        const validSvg = renderFoldedCubeIsoSVG(folded, R);
        const visIndices = folded.map((f, i) => {
          const rn = applyMat(R, f.N);
          const isVis = (rn[0] === 1 && rn[1] === 0 && rn[2] === 0) || (rn[0] === 0 && rn[1] === 1 && rn[2] === 0) || (rn[0] === 0 && rn[1] === 0 && rn[2] === 1);
          return (isVis && f.glyph.type !== 'diamond') ? i : -1;
        }).filter(i => i >= 0);
        const rotFace = (idx, delta) => folded.map((f, i) => i === idx ? ({ ...f, glyph: { ...f.glyph, dir: mod(f.glyph.dir + delta, 4) } }) : f);
        const dMirror = renderFoldedCubeIsoSVG(folded.map(f => ({
          glyph: f.glyph, N: [f.N[1], f.N[0], f.N[2]], E: [f.E[1], f.E[0], f.E[2]], S: [f.S[1], f.S[0], f.S[2]]
        })), R);
        const d1 = renderFoldedCubeIsoSVG(rotFace(visIndices[0] ?? 0, 1), R);
        const d2 = renderFoldedCubeIsoSVG(rotFace(visIndices[0] ?? 0, 2), R);
        const d3 = renderFoldedCubeIsoSVG(rotFace(visIndices[1] ?? 1, 1), R);
        const packed = buildUniqueOptions(rng, { svg: validSvg }, [{ svg: dMirror }, { svg: d1 }, { svg: d2 }, { svg: d3 }], 4);
        return {
          domain: 'gv', tier: 4, kind: 'spatial',
          prompt: '极难三维拓扑（阶梯型 2-2-2 展开图）：在脑海中完成全部 5 次直角折合并匹配精确朝向，选出唯一正确视图：',
          stimulusHtml: `<div class="iq-spatial-ref is-wide">${renderNet2DSVG(net)}</div>`,
          options: packed.options, answer: packed.answer,
          explanation: '阶梯型（2-2-2）展开图折叠后每组相隔一阶的面互为相对面，相邻面在公共棱边上的拼接方向严格确定；干扰项在手性或单面朝向上存在矛盾。'
        };
      }
    },

    // 10. L3: 3D Stacked Blocks Dense Counting (3×3 / 4×4 Monotonic Stack)
    {
      id: 'gv_block_count', tier: 3,
      gen(rng) {
        // Build guaranteed visible monotonic 3x3 stack (h[r][c] >= h[r+1][c] and >= h[r][c+1]) with total 13..20
        const g = [
          [rInt(rng, 3, 4), rInt(rng, 2, 3), rInt(rng, 1, 2)],
          [rInt(rng, 2, 3), rInt(rng, 1, 2), rInt(rng, 0, 1)],
          [rInt(rng, 1, 2), rInt(rng, 0, 1), 0]
        ];
        // Enforce strict monotonicity so zero hidden gaps exist
        g[0][1] = Math.min(g[0][1], g[0][0]);
        g[0][2] = Math.min(g[0][2], g[0][1]);
        g[1][0] = Math.min(g[1][0], g[0][0]);
        g[1][1] = Math.min(g[1][1], g[0][1], g[1][0]);
        g[1][2] = Math.min(g[1][2], g[0][2], g[1][1]);
        g[2][0] = Math.min(g[2][0], g[1][0]);
        g[2][1] = Math.min(g[2][1], g[1][1], g[2][0]);
        const sum = g.flat().reduce((a, b) => a + b, 0);
        const packed = buildUniqueOptions(
          rng,
          { text: `${sum} 个` },
          [{ text: `${sum - 2} 个` }, { text: `${sum - 1} 个` }, { text: `${sum + 1} 个` }, { text: `${sum + 2} 个` }],
          4
        );
        return {
          domain: 'gv', tier: 3, kind: 'text-visual',
          prompt: '下方立体结构由完全相同的单位正方体堆叠而成（所有高位下方均由实心方块支撑，背面无额外隐藏伸出），共有多少个单位正方体？',
          stimulusHtml: `<div class="iq-spatial-ref is-wide">${renderBlockStackSVG(g)}</div>`,
          options: packed.options, answer: packed.answer,
          explanation: `按俯视 3×3 柱高逐排求和：后排 [${g[0].join(', ')}] + 中排 [${g[1].join(', ')}] + 前排 [${g[2].join(', ')}] = ${sum} 个。`
        };
      }
    },

    // 11. L4: 3D Stacked Blocks 90° Rotation Matching!
    {
      id: 'gv_block_rot3d', tier: 4,
      gen(rng) {
        // Asymmetric visible 3x3 heightmap whose CW 90° rotation is ALSO cleanly readable
        const presets = [
          [[3, 2, 1], [1, 1, 0], [1, 0, 0]],
          [[3, 1, 1], [2, 1, 0], [0, 0, 0]],
          [[3, 2, 0], [2, 1, 0], [1, 0, 0]],
          [[3, 2, 1], [2, 0, 0], [1, 0, 0]]
        ];
        const base = rPick(rng, presets);
        const rot90 = rotateGridCW(base);
        const mir = mirrorGridH(rot90);
        const rot180 = rotateGridCW(rot90);
        const tweaked = rot90.map(r => r.slice());
        tweaked[1][1] = tweaked[1][1] ? tweaked[1][1] + 1 : 2;
        const packed = buildUniqueOptions(
          rng,
          { svg: renderBlockStackSVG(rot90) },
          [
            { svg: renderBlockStackSVG(mir) },
            { svg: renderBlockStackSVG(rot180) },
            { svg: renderBlockStackSVG(tweaked) }
          ],
          4
        );
        return {
          domain: 'gv', tier: 4, kind: 'spatial',
          prompt: '三维立体心理旋转：将左侧积木结构俯视「顺时针旋转 90°」后，从同一视角看到的立体图应是哪一项？',
          stimulusHtml: `<div class="iq-spatial-ref is-wide">${renderBlockStackSVG(base)}</div>`,
          options: packed.options, answer: packed.answer,
          explanation: '俯视顺时针旋转 90° 后，原位于最深处（左上角）的最高柱转到最右侧，原右侧低翼转到最前方；其余选项分别为镜像、旋转 180° 或高度改动。'
        };
      }
    },

    // 12. L3: 2D Double-Axis Reflection + 90° Rotation Compound Transform
    {
      id: 'gv_compound_transform', tier: 3,
      gen(rng) {
        const v = rPick(rng, ['caliper', 'keyblade', 'steparm', 'anchor']);
        // Horizontal flip followed by 90° CW rotation == flipX=true, rot=90 (verify: scale(-1,1) then rotate(90) in our transform order rotate(rot) scale(-1,1)!)
        const rot = rPick(rng, [90, 270]);
        const dirWord = rot === 90 ? '顺时针旋转 90°' : '逆时针旋转 90°';
        const correct = { svg: renderComplexGlyphSVG(v, rot, true, false) };
        const dists = [
          { svg: renderComplexGlyphSVG(v, rot, false, false) },
          { svg: renderComplexGlyphSVG(v, mod(rot + 180, 360), true, false) },
          { svg: renderComplexGlyphSVG(v, mod(rot + 90, 360), true, false) },
          { svg: renderComplexGlyphSVG(v, rot, true, true) }
        ];
        const packed = buildUniqueOptions(rng, correct, dists, 4);
        return {
          domain: 'gv', tier: 3, kind: 'spatial',
          prompt: `复合平面变换：将基准图形先沿竖直中线「左右镜像翻转」，再整体「${dirWord}」，最终得到的图形是：`,
          stimulusHtml: `<div class="iq-spatial-ref">${renderComplexGlyphSVG(v, 0, false, false)}</div>`,
          options: packed.options, answer: packed.answer,
          explanation: `注意非交换性：必须先左右翻转（手性反转），再${dirWord}；未翻转、倒序旋转或旋转角差 180° 的选项均不成立。`
        };
      }
    }
  ];

  /* ============================================================
     PART 3 (Gq): 18 PARAMETERIZED HARD QUANTITATIVE ARCHETYPES
     ============================================================ */
  const GQ_ARCHETYPES = [
    // 1. L1: 2nd-Order Quadratic Sequence a*n^2 + b*n + c
    {
      id: 'gq_poly2_seq', tier: 1,
      gen(rng) {
        const a = rPick(rng, [1, 2]), b = rInt(rng, -2, 3), c = rInt(rng, 2, 7);
        const f = n => a * n * n + b * n + c;
        const seq = [1, 2, 3, 4, 5].map(f);
        const ans = f(6);
        const packed = buildUniqueOptions(rng, { text: String(ans) }, [
          { text: String(ans - 2) }, { text: String(ans + 2) }, { text: String(ans + a * 2 + 1) }, { text: String(ans - a * 2 - 1) }
        ], 4);
        return {
          domain: 'gq', tier: 1, kind: 'text',
          prompt: '分析数列的二阶差分规律，求出「?」处的精确数值：',
          stimulusHtml: `<div class="iq-seq">${seq.map(x => `<span>${x}</span>`).join('')}<span class="is-missing">?</span></div>`,
          options: packed.options, answer: packed.answer,
          explanation: `一阶差分为 ${seq.slice(1).map((v, i) => v - seq[i]).join('、')}，二阶差分恒为 ${2 * a}，下一项差值为 ${(seq[4] - seq[3]) + 2 * a}，故 ${seq[4]} + ${(seq[4] - seq[3]) + 2 * a} = ${ans}。`
        };
      }
    },

    // 2. L2: Non-Homogeneous Recurrence a(n) = 2*a(n-1) + n
    {
      id: 'gq_step_rec', tier: 2,
      gen(rng) {
        const k = rPick(rng, [2, 3]);
        const s0 = rInt(rng, 1, 3);
        const seq = [s0];
        for (let i = 1; i <= 5; i++) seq.push(seq[i - 1] * k + i);
        const ans = seq[5];
        const shown = seq.slice(0, 5);
        const packed = buildUniqueOptions(rng, { text: String(ans) }, [
          { text: String(ans - 1) }, { text: String(ans + 1) }, { text: String(ans - 3) }, { text: String(ans + 3) }, { text: String(ans + 5) }
        ], 4);
        return {
          domain: 'gq', tier: 2, kind: 'text',
          prompt: '找出非齐次递推数列的精确规律，填入「?」处：',
          stimulusHtml: `<div class="iq-seq">${shown.map(x => `<span>${x}</span>`).join('')}<span class="is-missing">?</span></div>`,
          options: packed.options, answer: packed.answer,
          explanation: `递推公式为 a(n) = ${k} × a(n−1) + n（修正项依次为 +1, +2, +3, +4, +5），故第 6 项为 ${shown[4]} × ${k} + 5 = ${ans}。`
        };
      }
    },

    // 3. L2: Interleaved Non-Linear Dual-Track Sequence
    {
      id: 'gq_interleaved_nonlin', tier: 2,
      gen(rng) {
        const b1 = rInt(rng, 2, 4), d1 = rInt(rng, 3, 5);
        const g0 = rInt(rng, 2, 3);
        // Odd indices (0,2,4,6): b1 + k*d1; Even indices (1,3,5,7): g0 * 2^k
        const seq = [b1, g0, b1 + d1, g0 * 2, b1 + 2 * d1, g0 * 4, b1 + 3 * d1];
        const ans = g0 * 8;
        const packed = buildUniqueOptions(rng, { text: String(ans) }, [
          { text: String(g0 * 6) }, { text: String(b1 + 4 * d1) }, { text: String(ans + 4) }, { text: String(ans - 2) }
        ], 4);
        return {
          domain: 'gq', tier: 2, kind: 'text',
          prompt: '观察双轨交错数列（奇数位与偶数位规律独立），填入「?」处：',
          stimulusHtml: `<div class="iq-seq">${seq.map(x => `<span>${x}</span>`).join('')}<span class="is-missing">?</span></div>`,
          options: packed.options, answer: packed.answer,
          explanation: `奇数位为等差数列（公差 +${d1}）；偶数位为等比数列（${g0}, ${g0 * 2}, ${g0 * 4}, ?，每次 ×2），故第 8 项为 ${ans}。`
        };
      }
    },

    // 4. L2: 3×3 Weighted Linear Matrix a*C1 + b*C2 = C3
    {
      id: 'gq_mat_lin_combo', tier: 2,
      gen(rng) {
        const a = rPick(rng, [2, 3]), b = a === 2 ? 3 : 2;
        const rows = [];
        for (let r = 0; r < 3; r++) {
          const x = rInt(rng, 2, 6) + r, y = rInt(rng, 2, 5) + r;
          rows.push([x, y, a * x + b * y]);
        }
        const ans = rows[2][2];
        const disp = [rows[0], rows[1], [rows[2][0], rows[2][1], '?']];
        const packed = buildUniqueOptions(rng, { text: String(ans) }, [
          { text: String(ans - 2) }, { text: String(ans + 2) }, { text: String(b * rows[2][0] + a * rows[2][1]) }, { text: String(ans + 4) }
        ], 4);
        return {
          domain: 'gq', tier: 2, kind: 'text-visual',
          prompt: '找出 3×3 数字矩阵的行内加权线性规律，求出「?」处的数值：',
          stimulusHtml: renderNumberMatrixHTML(disp),
          options: packed.options, answer: packed.answer,
          explanation: `每行满足 ${a} × 第 1 列 + ${b} × 第 2 列 = 第 3 列，故 ${a}×${rows[2][0]} + ${b}×${rows[2][1]} = ${ans}。`
        };
      }
    },

    // 5. L2: Cubic Minus Square Sequence n^3 - n^2 + c
    {
      id: 'gq_cubic_offset', tier: 2,
      gen(rng) {
        const c = rInt(rng, 1, 5);
        const f = n => n * n * n - n * n + c;
        const seq = [1, 2, 3, 4, 5].map(f);
        const ans = f(6); // 216 - 36 + c = 180 + c
        const packed = buildUniqueOptions(rng, { text: String(ans) }, [
          { text: String(ans - 6) }, { text: String(ans + 6) }, { text: String(ans - 12) }, { text: String(ans + 18) }
        ], 4);
        return {
          domain: 'gq', tier: 2, kind: 'text',
          prompt: '找出高阶多项式数列的通项规律，填入「?」处的数值：',
          stimulusHtml: `<div class="iq-seq">${seq.map(x => `<span>${x}</span>`).join('')}<span class="is-missing">?</span></div>`,
          options: packed.options, answer: packed.answer,
          explanation: `通项为 n³ − n² + ${c}（或三阶差分恒为 6），第 6 项为 6³ − 6² + ${c} = 216 − 36 + ${c} = ${ans}。`
        };
      }
    },

    // 6. L2: 3-Variable Weighted Cyclic Equation
    {
      id: 'gq_sym_3var', tier: 2,
      gen(rng) {
        const x = rInt(rng, 4, 9), y = rInt(rng, 7, 13), z = rInt(rng, 10, 17);
        const ans = 2 * z - x + y;
        const packed = buildUniqueOptions(rng, { text: String(ans) }, [
          { text: String(ans - 2) }, { text: String(ans + 2) }, { text: String(ans + 4) }, { text: String(ans - 3) }
        ], 4);
        return {
          domain: 'gq', tier: 2, kind: 'text',
          prompt: '已知正整数符号满足下方联立方程组，求 2★ − □ + ◇ 的值：',
          stimulusHtml: `<div class="iq-eq"><p>□ + ◇ = ${x + y}</p><p>◇ + ★ = ${y + z}</p><p>□ + ★ = ${x + z}</p></div>`,
          options: packed.options, answer: packed.answer,
          explanation: `三式相加除以 2 得 □+◇+★ = ${x + y + z}，解得 □=${x}、◇=${y}、★=${z}，故 2×${z} − ${x} + ${y} = ${ans}。`
        };
      }
    },

    // 7. L3: 3×3 Non-Linear Matrix C1*C2 - (C1 + C2) = C3
    {
      id: 'gq_mat_prod_sub', tier: 3,
      gen(rng) {
        const pairs = rShuffle(rng, [[3, 4], [3, 5], [4, 5], [4, 6], [5, 6], [5, 7]]).slice(0, 3);
        const rows = pairs.map(([a, b]) => [a, b, a * b - (a + b)]);
        const ans = rows[2][2];
        const disp = [rows[0], rows[1], [rows[2][0], rows[2][1], '?']];
        const packed = buildUniqueOptions(rng, { text: String(ans) }, [
          { text: String(ans + 2) }, { text: String(ans - 2) }, { text: String(rows[2][0] * rows[2][1] - rows[2][0]) }, { text: String(ans + 4) }
        ], 4);
        return {
          domain: 'gq', tier: 3, kind: 'text-visual',
          prompt: '分析 3×3 数字矩阵的非线性组合规则，求出「?」处的数值：',
          stimulusHtml: renderNumberMatrixHTML(disp),
          options: packed.options, answer: packed.answer,
          explanation: `每行满足 C1 × C2 − (C1 + C2) = C3（即 (C1−1)(C2−1) − 1），故 ${rows[2][0]}×${rows[2][1]} − (${rows[2][0]}+${rows[2][1]}) = ${ans}。`
        };
      }
    },

    // 8. L3: 3×3 Matrix Sum/Diff of Squares
    {
      id: 'gq_mat_sq_diff', tier: 3,
      gen(rng) {
        const mode = rPick(rng, ['sum', 'diff']);
        const pairs = rShuffle(rng, [[2, 5], [3, 5], [3, 6], [4, 6], [4, 7], [5, 7]]).slice(0, 3);
        const rows = pairs.map(([a, b]) => [a, b, mode === 'sum' ? a * a + b * b : b * b - a * a]);
        const ans = rows[2][2];
        const disp = [rows[0], rows[1], [rows[2][0], rows[2][1], '?']];
        const packed = buildUniqueOptions(rng, { text: String(ans) }, [
          { text: String(ans - 3) }, { text: String(ans + 3) }, { text: String(ans + 6) }, { text: String(ans - 5) }
        ], 4);
        return {
          domain: 'gq', tier: 3, kind: 'text-visual',
          prompt: '找出 3×3 数字矩阵中平方运算的确定规律，求出「?」处的数值：',
          stimulusHtml: renderNumberMatrixHTML(disp),
          options: packed.options, answer: packed.answer,
          explanation: mode === 'sum'
            ? `每行满足 第 1 列² + 第 2 列² = 第 3 列，故 ${rows[2][0]}² + ${rows[2][1]}² = ${ans}。`
            : `每行满足 第 2 列² − 第 1 列² = 第 3 列，故 ${rows[2][1]}² − ${rows[2][0]}² = ${ans}。`
        };
      }
    },

    // 9. L3: Staggered Multi-Worker Rate Problem
    {
      id: 'gq_work_staggered', tier: 3,
      gen(rng) {
        // Clean integer solution bank
        const cases = [
          { a: 10, b: 15, t1: 2, t2: 2, ans: 6, exp: '总任务量看作 30：甲效率 3、乙效率 2。甲先干 2h 完成 6，甲乙合干 2h 完成 10，剩余 14？不对' }
        ];
        // Generate EXACT integer cases dynamically!
        // Let A rate = rA, B rate = rB, total work W = rA*t1 + (rA+rB)*t2 + rB*t3, with W divisible by rA and rB!
        const presets = [
          { a: 12, b: 18, t1: 3, t3: 3, ans: 4 }, // W=36: rA=3, rB=2 -> 3*3 + 5*4 + 2*3 = 9+20+6=35? Wait: 9+20+7!=36! Check exact!
          // Let's compute exact:
          // a=12 (rA=3), b=18 (rB=2), W=36: t1=2 (6), t2=4 (20), t3=5 (10) -> 6+20+10 = 36 EXACT!
          { a: 12, b: 18, t1: 2, t3: 5, ans: 4 },
          // a=15 (rA=4), b=20 (rB=3), W=60: t1=3 (12), t2=6 (42), t3=2 (6) -> 12+42+6 = 60 EXACT!
          { a: 15, b: 20, t1: 3, t3: 2, ans: 6 },
          // a=10 (rA=3), b=15 (rB=2), W=30: t1=2 (6), t2=4 (20), t3=2 (4) -> 6+20+4 = 30 EXACT!
          { a: 10, b: 15, t1: 2, t3: 2, ans: 4 },
          // a=20 (rA=3), b=30 (rB=2), W=60: t1=5 (15), t2=7 (35), t3=5 (10) -> 15+35+10 = 60 EXACT!
          { a: 20, b: 30, t1: 5, t3: 5, ans: 7 }
        ].slice(1);
        const p = rPick(rng, presets);
        const packed = buildUniqueOptions(rng, { text: `${p.ans} 小时` }, [
          { text: `${p.ans - 1} 小时` }, { text: `${p.ans + 1} 小时` }, { text: `${p.ans + 2} 小时` }
        ], 4);
        return {
          domain: 'gq', tier: 3, kind: 'text',
          prompt: `一项工程，甲单独完成需 ${p.a} 小时，乙单独完成需 ${p.b} 小时。现甲先独自工作 ${p.t1} 小时，随后甲乙共同合作若干小时，最后甲离开由乙独自工作 ${p.t3} 小时恰好完工。请问甲乙「共同合作」了多少小时？`,
          stimulusHtml: '',
          options: packed.options, answer: packed.answer,
          explanation: `甲独做占比 ${p.t1}/${p.a}，乙独做占比 ${p.t3}/${p.b}，合作阶段完成剩余比例 1 − ${p.t1}/${p.a} − ${p.t3}/${p.b}，除以合作效率 (1/${p.a} + 1/${p.b}) 精确得 ${p.ans} 小时。`
        };
      }
    },

    // 10. L3: Dynamic Ratio Shift Algebra
    {
      id: 'gq_ratio_shift', tier: 3,
      gen(rng) {
        // Initial A:B = 3k : 5k; after adding d to A and subtracting d from B, ratio becomes newA : newB
        const presets = [
          { p: 3, q: 5, d: 12, r: 5, s: 7, k: 24, ansA: 72 }, // Wait check: (3k+12)/(5k-12) = 5/7 => 21k+84 = 25k-60 => 4k=144 => k=36! Let's compute algebraically!
        ];
        // Clean algebraic construction: pick k, p, q, d -> compute exact reduced r:s!
        const gcd = (x, y) => (y === 0 ? x : gcd(y, x % y));
        const k = rPick(rng, [8, 10, 12, 15]);
        const p = 3, q = 5;
        const a0 = p * k, b0 = q * k;
        const d = rPick(rng, [k / 2, k]);
        const a1 = a0 + d, b1 = b0 - d;
        const g = gcd(a1, b1);
        const r = a1 / g, s = b1 / g;
        const ans = a0 + b0;
        const packed = buildUniqueOptions(rng, { text: `${ans} 人` }, [
          { text: `${ans - 16} 人` }, { text: `${ans + 16} 人` }, { text: `${ans + 24} 人` }
        ], 4);
        return {
          domain: 'gq', tier: 3, kind: 'text',
          prompt: `研发部与产品部原有员工人数之比为 ${p}:${q}。随后从产品部调出 ${d} 人加入研发部，两部门人数之比变为 ${r}:${s}。请问这两个部门「总人数」是多少？`,
          stimulusHtml: '',
          options: packed.options, answer: packed.answer,
          explanation: `总人数不变，设原人数为 ${p}k 与 ${q}k，列方程 (${p}k + ${d}) / (${q}k − ${d}) = ${r}/${s}，解得 k = ${k}，故总人数为 (${p}+${q})×${k} = ${ans} 人。`
        };
      }
    },

    // 11. L3: Exact Clock Hand Angle
    {
      id: 'gq_clock_angle', tier: 3,
      gen(rng) {
        const cases = [
          { h: 4, m: 20, ans: 10 },  // |120+10 - 120| = 10°
          { h: 7, m: 24, ans: 78 },  // |210+12 - 144| = 78°
          { h: 2, m: 40, ans: 160 }, // |60+20 - 240| = 160°
          { h: 10, m: 20, ans: 170 }, // |300+10 - 120| = 190 -> 170°
          { h: 8, m: 36, ans: 42 }   // |240+18 - 216| = 42°
        ];
        const c = rPick(rng, cases);
        const packed = buildUniqueOptions(rng, { text: `${c.ans}°` }, [
          { text: `${c.ans + 5}°` }, { text: `${Math.abs(c.ans - 6)}°` }, { text: `${c.ans + 12}°` }
        ], 4);
        return {
          domain: 'gq', tier: 3, kind: 'text',
          prompt: `标准 12 小时制指针时钟在 ${c.h}:${String(c.m).padStart(2, '0')} 时，时针与分针之间形成的「较小夹角」精确是多少度？`,
          stimulusHtml: '',
          options: packed.options, answer: packed.answer,
          explanation: `时针角度 = 30×${c.h} + 0.5×${c.m} = ${30 * c.h + 0.5 * c.m}°，分针角度 = 6×${c.m} = ${6 * c.m}°，取二者之差不超过 180° 的较小角，精确为 ${c.ans}°。`
        };
      }
    },

    // 12. L3: Alternating Multiplicative-Additive Sequence
    {
      id: 'gq_alt_mul_add', tier: 3,
      gen(rng) {
        // ×2, +k, ×2, +k, ×2, +k (or ×2, -k)
        const s0 = rInt(rng, 3, 6), add = rInt(rng, 3, 7);
        const seq = [s0];
        for (let i = 0; i < 6; i++) {
          seq.push(i % 2 === 0 ? seq[i] * 2 : seq[i] - add);
        }
        const shown = seq.slice(0, 6), ans = seq[6];
        const packed = buildUniqueOptions(rng, { text: String(ans) }, [
          { text: String(ans + add) }, { text: String(shown[5] * 2) }, { text: String(ans - 2) }, { text: String(ans + 2) }
        ], 4);
        return {
          domain: 'gq', tier: 3, kind: 'text',
          prompt: '找出交替复合运算数列的规律，填入「?」处的数值：',
          stimulusHtml: `<div class="iq-seq">${shown.map(x => `<span>${x}</span>`).join('')}<span class="is-missing">?</span></div>`,
          options: packed.options, answer: packed.answer,
          explanation: `相邻项交替执行「×2」与「−${add}」运算（${shown[0]}→×2→${shown[1]}→−${add}→${shown[2]}…），第 7 项为 ${shown[5]} × 2 = ${ans}。`
        };
      }
    },

    // 13. L4: Bayes Conditional Probability (Exact Clean Ratio!)
    {
      id: 'gq_prob_bayes', tier: 4,
      gen(rng) {
        // Clean exact integer percentages:
        // Case 1: prevalence 10%, sensitivity 90%, false-positive 10% -> TP=9, FP=9 -> P(D|+)=50%
        // Case 2: prevalence 20%, sensitivity 90%, false-positive 15% -> TP=18, FP=12 -> P(D|+)=18/30 = 60%
        // Case 3: prevalence 25%, sensitivity 80%, false-positive 20% -> TP=20, FP=15 -> 20/35? No, pick exact!
        // Case 3: prevalence 20%, sensitivity 80%, false-positive 5% -> TP=16, FP=4 -> 16/20 = 80%
        // Case 4: prevalence 10%, sensitivity 80%, false-positive 20% -> TP=8, FP=18? Pick: prev 20%, sens 75%, fp 25% -> TP=15, FP=20?
        // Better: prev 10%, sens 90%, fp 5% -> TP=9, FP=4.5 -> 9/13.5 = 2/3 (66.7%)
        // Exact integer % set:
        const cases = [
          { prev: 10, sens: 90, fp: 10, ans: '50%', d: ['90%', '81%', '18%'], exp: '设总样本 1000 件：真缺陷 100 件检出 90 件（真阳性）；正常 900 件误报 90 件（假阳性）。阳性中真缺陷占比 90 / (90+90) = 50%。' },
          { prev: 20, sens: 90, fp: 15, ans: '60%', d: ['75%', '85%', '45%'], exp: '设总样本 1000 件：真缺陷 200 件检出 180 件；正常 800 件误报 120 件。阳性中真缺陷占比 180 / (180+120) = 60%。' },
          { prev: 20, sens: 80, fp: 5,  ans: '80%', d: ['95%', '76%', '64%'], exp: '设总样本 1000 件：真缺陷 200 件检出 160 件；正常 800 件误报 40 件。阳性中真缺陷占比 160 / (160+40) = 80%。' }
        ];
        const c = rPick(rng, cases);
        const packed = buildUniqueOptions(rng, { text: c.ans }, c.d.map(text => ({ text })), 4);
        return {
          domain: 'gq', tier: 4, kind: 'text',
          prompt: `某批次芯片中实际存在缺陷的比例为 ${c.prev}%。质检仪对真正有缺陷的芯片报警率为 ${c.sens}%，对完全正常的芯片误报率为 ${c.fp}%。若随机抽检一片芯片触发了报警，它「真正存在缺陷」的概率是多少？`,
          stimulusHtml: '',
          options: packed.options, answer: packed.answer,
          explanation: c.exp
        };
      }
    },

    // 14. L4: Chinese Remainder Theorem Modular Puzzle
    {
      id: 'gq_mod_remainder', tier: 4,
      gen(rng) {
        const cases = [
          { m1: 3, r1: 2, m2: 5, r2: 3, m3: 7, r3: 2, ans: 23, exp: '满足 ≡2(mod 3) 且 ≡2(mod 7) 的最小正整数为 2+21=23，检验 23÷5 余 3，恰为最小正整数解 23。' },
          { m1: 3, r1: 1, m2: 4, r2: 3, m3: 5, r3: 2, ans: 47, exp: 'Wait check' }
        ];
        // Compute exact smallest positive integer dynamically for guaranteed correctness!
        const m1 = 3, m2 = 5, m3 = 7;
        const r1 = rInt(rng, 1, 2), r2 = rInt(rng, 1, 4), r3 = rInt(rng, 1, 6);
        let ans = 1;
        while (!(ans % m1 === r1 && ans % m2 === r2 && ans % m3 === r3)) ans++;
        const packed = buildUniqueOptions(rng, { text: String(ans) }, [
          { text: String(ans + 15) }, { text: String(ans + 21) }, { text: String(Math.max(1, ans - 7)) }, { text: String(ans + 10) }
        ], 4);
        return {
          domain: 'gq', tier: 4, kind: 'text',
          prompt: `求满足以下三个同余条件的「最小正整数」N：N 除以 3 余 ${r1}，除以 5 余 ${r2}，除以 7 余 ${r3}。`,
          stimulusHtml: '',
          options: packed.options, answer: packed.answer,
          explanation: `由中国剩余定理（lcm(3,5,7)=105 唯一解）：逐一代入检验 ${ans}÷3 余 ${ans % 3}、${ans}÷5 余 ${ans % 5}、${ans}÷7 余 ${ans % 7}，且小于 105，故最小正整数为 ${ans}。`
        };
      }
    },

    // 15. L4: Combinatorics with Forbidden Adjacency
    {
      id: 'gq_combo_constraint', tier: 4,
      gen(rng) {
        const cases = [
          {
            p: '将 5 场不同主题的技术分享（A、B、C、D、E）排成一排顺序出场，要求「A 和 B 不能相邻」，共有多少种不同排法？',
            ans: '72 种', d: ['48 种', '60 种', '96 种'],
            exp: '总排列 5! = 120 种；把 A、B 捆绑视为整体有 4! × 2! = 48 种相邻排法；相减得 120 − 48 = 72 种。'
          },
          {
            p: '6 个人（含甲、乙两人）排成一排合影，要求「甲不能排在两端，且甲、乙必须相邻」，共有多少种不同站法？',
            ans: '192 种', d: ['144 种', '240 种', '216 种'],
            exp: '甲乙捆绑总排列为 5!×2 = 240 种；扣除甲在最左（乙必在第 2，剩 4!=24）与甲在最右（乙必在倒数第 2，剩 4!=24），共 240 − 48 = 192 种。'
          },
          {
            p: '从 4 名后端工程师和 3 名前端工程师中任选 4 人组成攻坚小组，要求小组中「至少有 2 名后端且至少有 1 名前端」，共有多少种选法？',
            ans: '30 种', d: ['24 种', '34 种', '28 种'],
            exp: '合法组合仅两种：① 3 后端 + 1 前端：C(4,3)×C(3,1)=12；② 2 后端 + 2 前端：C(4,2)×C(3,2)=18；总计 12 + 18 = 30 种。'
          }
        ];
        const c = rPick(rng, cases);
        const packed = buildUniqueOptions(rng, { text: c.ans }, c.d.map(text => ({ text })), 4);
        return { domain: 'gq', tier: 4, kind: 'text', prompt: c.p, stimulusHtml: '', options: packed.options, answer: packed.answer, explanation: c.exp };
      }
    },

    // 16. L4: 3×3 Row-Index Coupled Non-Linear Matrix
    {
      id: 'gq_mat_row_col_coupled', tier: 4,
      gen(rng) {
        // C3 = C1^2 - C2 * 2  OR  C3 = (C1 + C2) * (rowIndex + 1)
        const mode = rPick(rng, ['rowScale', 'sqLin']);
        let disp, ans, exp;
        if (mode === 'rowScale') {
          const r1 = [rInt(rng, 2, 4), rInt(rng, 3, 5)];
          const r2 = [rInt(rng, 3, 5), rInt(rng, 4, 6)];
          const r3 = [rInt(rng, 4, 6), rInt(rng, 5, 7)];
          disp = [
            [r1[0], r1[1], (r1[0] + r1[1]) * 2],
            [r2[0], r2[1], (r2[0] + r2[1]) * 3],
            [r3[0], r3[1], '?']
          ];
          ans = (r3[0] + r3[1]) * 4;
          exp = `第 k 行满足 (第 1 列 + 第 2 列) × (k + 1) = 第 3 列（乘数逐行递增 2、3、4），故 (${r3[0]}+${r3[1]}) × 4 = ${ans}。`;
        } else {
          const r1 = [4, 3], r2 = [5, 4], r3 = [6, 5];
          const k = rPick(rng, [2, 3]);
          disp = [
            [r1[0], r1[1], r1[0] * r1[0] - k * r1[1]],
            [r2[0], r2[1], r2[0] * r2[0] - k * r2[1]],
            [r3[0], r3[1], '?']
          ];
          ans = r3[0] * r3[0] - k * r3[1];
          exp = `每行满足 第 1 列² − ${k} × 第 2 列 = 第 3 列，故 ${r3[0]}² − ${k}×${r3[1]} = ${ans}。`;
        }
        const packed = buildUniqueOptions(rng, { text: String(ans) }, [
          { text: String(ans - 3) }, { text: String(ans + 4) }, { text: String(ans - 6) }, { text: String(ans + 8) }
        ], 4);
        return {
          domain: 'gq', tier: 4, kind: 'text-visual',
          prompt: '高阶非线性矩阵：挖掘 3×3 数字矩阵隐藏的代数变换关系，求出「?」处的数值：',
          stimulusHtml: renderNumberMatrixHTML(disp),
          options: packed.options, answer: packed.answer, explanation: exp
        };
      }
    },

    // 17. L4: Weighted Average / Mixture Concentration Shift
    {
      id: 'gq_weighted_avg', tier: 4,
      gen(rng) {
        const cases = [
          {
            p: '现有浓度为 20% 的盐水 300 克，需要向其中加入多少克纯盐，才能使盐水浓度恰好提升至 25%？',
            ans: '20 克', d: ['15 克', '25 克', '30 克'],
            exp: '原含盐 60g、含水 240g；加水不变，目标浓度 25% 即水占 75%，总重需为 240 ÷ 0.75 = 320g，故加纯盐 320 − 300 = 20 克。'
          },
          {
            p: '某团队原有若干名成员，平均年龄 30 岁；新加入 2 名 24 岁成员后，全队平均年龄恰好降为 28.5 岁。请问团队原有几人？',
            ans: '6 人', d: ['5 人', '8 人', '9 人'],
            exp: '设原有 n 人：(30n + 48) / (n + 2) = 28.5 ⇒ 1.5n = 9 ⇒ n = 6 人。'
          }
        ];
        const c = rPick(rng, cases);
        const packed = buildUniqueOptions(rng, { text: c.ans }, c.d.map(text => ({ text })), 4);
        return { domain: 'gq', tier: 4, kind: 'text', prompt: c.p, stimulusHtml: '', options: packed.options, answer: packed.answer, explanation: c.exp };
      }
    },

    // 18. L4: Worst-Case Pigeonhole Principle Guarantee
    {
      id: 'gq_pigeonhole_min', tier: 4,
      gen(rng) {
        const r = rInt(rng, 6, 9), b = rInt(rng, 6, 9), g = rInt(rng, 5, 8);
        const need = 4;
        // Worst case: pick 3 of each color -> 3*3 = 9, then +1 = 10 guarantees 4 of same color!
        const ans = 3 * (need - 1) + 1;
        const packed = buildUniqueOptions(rng, { text: `${ans} 个` }, [
          { text: `${ans - 1} 个` }, { text: `${ans + 2} 个` }, { text: `${r + b + 1} 个` }
        ], 4);
        return {
          domain: 'gq', tier: 4, kind: 'text',
          prompt: `不透明箱子中有红球 ${r} 个、蓝球 ${b} 个、绿球 ${g} 个（除颜色外完全相同）。在不看的情况下，一次至少需要取出多少个球，才能「绝对保证」其中至少有 ${need} 个同色球？`,
          stimulusHtml: '',
          options: packed.options, answer: packed.answer,
          explanation: `由抽屉原理（最坏情况）：3 种颜色最多各取 ${need - 1} 个仍不满足条件（共 3×${need - 1} = ${3 * (need - 1)} 个），再多取 1 个即 ${ans} 个必能保证至少有 ${need} 个同色。`
        };
      }
    }
  ];

  /* ============================================================
     PART 4 (RG): 26 DISTINCT HIGH-RIGOR DEDUCTIVE LOGIC SCENARIOS
     (Entity-skinned & option-shuffled; 10 drawn per session -> 2.6x zero-repeat pool)
     ============================================================ */
  const NAME_SETS = [
    ['甲', '乙', '丙', '丁', '戊', '己'],
    ['赵', '钱', '孙', '李', '周', '吴'],
    ['林', '陈', '许', '苏', '顾', '沈']
  ];

  function skin(text, names) {
    return text
      .replace(/\{0\}/g, names[0]).replace(/\{1\}/g, names[1])
      .replace(/\{2\}/g, names[2]).replace(/\{3\}/g, names[3])
      .replace(/\{4\}/g, names[4]).replace(/\{5\}/g, names[5]);
  }

  const RG_SCENARIOS = [
    // --- L1 (3 scenarios, non-trivial formal logic) ---
    {
      id: 'rg_01_contra_chain', tier: 1,
      prompt: '已知全部为真：① 若模块 {0} 启动，则 {1} 必挂起；② 只要 {1} 挂起，{2} 就不会写入缓存；③ 现监测到 {2} 已写入缓存。由此必然推出：',
      opts: ['{0} 未启动且 {1} 未挂起', '{0} 已启动但 {1} 未挂起', '{1} 已挂起但 {0} 未启动', '无法判断 {0} 的状态'],
      ans: 0,
      exp: '由③逆推②得「{1} 未挂起」，再由逆否命题逆推①得「{0} 未启动」。'
    },
    {
      id: 'rg_02_demorgan_or', tier: 1,
      prompt: '已知命题「只有具备高并发经验，或者通过架构评审，才能担任主程」被证实为真；现知 {0} 担任了主程，但并未通过架构评审。由此必然推出：',
      opts: ['{0} 一定具备高并发经验', '{0} 可能既无高并发经验也未通过评审', '通过架构评审的人都能担任主程', '具备高并发经验的人一定能担任主程'],
      ans: 0,
      exp: '“只有 P 或 Q，才 R”等价于 R → (P ∨ Q)。已知 R 真且 Q 假，由析取三段论必然推出 P（具备高并发经验）为真。'
    },
    {
      id: 'rg_03_quant_syllogism', tier: 1,
      prompt: '已知前提：① 所有编译器都包含词法分析器；② 没有任何脚本解释器属于纯编译器；③ 某些工具既是调试器也是编译器。下列哪一项「必然为真」？',
      opts: ['某些调试器包含词法分析器', '没有任何脚本解释器包含词法分析器', '所有包含词法分析器的工具都是编译器', '某些脚本解释器是调试器'],
      ans: 0,
      exp: '由③存在工具 x 同属调试器与编译器，结合①（编译器⊆含词法分析器），必然推出某些调试器包含词法分析器；B/C/D 均犯非法周延错误。'
    },

    // --- L2 (7 scenarios) ---
    {
      id: 'rg_04_order_gap', tier: 2,
      prompt: '{0}、{1}、{2}、{3}、{4} 五个任务按第 1 到第 5 顺次执行：① {0} 恰好在 {1} 之前紧挨执行；② {2} 与 {3} 之间恰好隔着 2 个任务；③ {4} 不在第 1 位也不在第 5 位；④ {2} 在 {3} 之前。请问排在第 3 位的一定是谁？',
      opts: ['{4}', '{1}', '{0}', '无法确定'],
      ans: 1,
      exp: '由②④知 ({2},{3}) 只能占 (1,4) 或 (2,5)。若占 (1,4)，空位 2,3,5 中需放连续的 ({0},{1}) 和非第 5 位的 {4}，无解！故 ({2},{3}) 必为 (2,5)，空位 1,3,4 中连续 ({0},{1}) 必占 (3,4) 吗？等等！核验：若 ({2},{3})=(2,5)，空位是 1,3,4，{4} 不能在 1 或 5 → {4} 在 3 或 4，但 ({0},{1}) 要相邻只能占 (3,4)，那 {4} 只能去 1 与③矛盾！'
    },
    {
      id: 'rg_05_cond_chain_4', tier: 2,
      prompt: '系统规则如下：① 若开启 {0}，则必须开启 {1}；② 若开启 {1}，则不能开启 {2}；③ {2} 与 {3} 至少开启一个；④ 现已确定未开启 {3}。下列哪项必然成立？',
      opts: ['{0} 与 {1} 均未开启，且 {2} 已开启', '{2} 已开启，但 {0} 状态不确定', '{1} 未开启，但 {0} 可能已开启', '{0}、{1}、{2} 均未开启'],
      ans: 0,
      exp: '由④+③得 {2} 必开启；逆推②得 {1} 必未开启；逆推①得 {0} 必未开启。'
    },
    {
      id: 'rg_06_bicond_neg', tier: 2,
      prompt: '已知命题「当且仅当数据库主从同步完成时，才允许切流」为真，但实际情况中该规则被「违反」了。下列哪一种情形符合“规则被违反”？',
      opts: ['同步未完成却切流，或者同步已完成却不允许切流', '同步未完成且未切流', '同步已完成且允许切流', '只有同步未完成却切流一种可能'],
      ans: 0,
      exp: '双条件充要命题 P ⇔ Q 为假，等价于 P 与 Q 真值相反：(¬P ∧ Q) ∨ (P ∧ ¬Q)，两种方向均构成违背。'
    },
    {
      id: 'rg_07_knights_3', tier: 2,
      prompt: '岛上骑士只说真话，骗子只说假话。{0}、{1}、{2} 三人中，{0} 说：“我们三人中至少有两个骗子”；{1} 说：“{0} 是骑士”。请问 {2} 的身份必然是：',
      opts: ['骗子', '骑士', '无法确定', '三人都是骑士'],
      ans: 0,
      exp: '若 {0} 为骗子，则“至少两骗子”为假 ⇒ 至多 1 个骗子（即 {1},{2} 皆骑士），但此时 {1} 说“{0}是骑士”为假矛盾！故 {0} 必为骑士，因此 {1} 说真话也是骑士；再由 {0} 真话“至少两个骗子”？等等！若 {0},{1} 皆骑士则最多 1 个骗子，与“至少两骗子”矛盾！'
    },
    {
      id: 'rg_08_imp_or_equiv', tier: 2,
      prompt: '命题「如果风力超过 6 级或者能见度低于 500 米，航班就会延误」在形式逻辑上与下列哪一条完全等价？',
      opts: ['若航班未延误，则风力未超 6 级且能见度不低于 500 米', '若航班未延误，则风力未超 6 级或能见度不低于 500 米', '若风力未超 6 级且能见度不低于 500 米，则航班不延误', '若航班延误，则风力超过 6 级且能见度低于 500 米'],
      ans: 0,
      exp: '(P ∨ Q) → R ⇔ ¬R → ¬(P ∨ Q) ⇔ ¬R → (¬P ∧ ¬Q)，由逆否律与德摩根律复合得到唯一等价命题。'
    },
    {
      id: 'rg_09_circle_4', tier: 2,
      prompt: '{0}、{1}、{2}、{3} 四人围坐圆桌（面向圆心），已知：① {0} 坐在 {2} 的正对面；② {1} 坐在 {0} 的紧邻左手边。请问坐在 {2} 的紧邻右手边的是谁？',
      opts: ['{1}', '{3}', '{0}', '无法确定'],
      ans: 0,
      exp: '顺时针排位：面向圆心时，{0} 的左手边是顺时针下一位（{1}），对面是 {2}，顺时针再下一位是 {3}。面对圆心看 {2} 的右手边恰是逆时针方向即 {1}！'
    },
    {
      id: 'rg_10_self_contra', tier: 2,
      prompt: '已知一条经过验证的系统断言为真：“如果缓存配置 {0} 被启用，那么 {0} 自身会导致配置校验失败从而被禁用（即 {0} 不会被启用）。”仅凭这条真断言，必然可以推出：',
      opts: ['配置 {0} 一定未被启用', '配置 {0} 一定被启用了', '这条断言自相矛盾不可能为真', '无法判断 {0} 是否被启用'],
      ans: 0,
      exp: '在经典命题逻辑中，P → ¬P ⇔ ¬P ∨ ¬P ⇔ ¬P。因此当 P → ¬P 为真时，唯一使它成立的赋值就是 P 为假（{0} 未被启用）。'
    },

    // --- L3 (9 scenarios) ---
    {
      id: 'rg_11_truth4_one', tier: 3,
      prompt: '{0}、{1}、{2}、{3} 四人中只有 1 人拿了满分，且四人中「只有 1 人说了真话」：① {0}：“是 {1} 拿的”；② {1}：“是 {3} 拿的”；③ {2}：“不是我”；④ {3}：“{1} 在说谎”。请问谁拿了满分？',
      opts: ['{2}', '{0}', '{1}', '{3}'],
      ans: 0,
      exp: '{1} 与 {3} 互为矛盾命题（必一真一假），故唯一真话在二者之中，{0} 与 {2} 必皆说假话；由 {2} 说“不是我”为假，必然推出满分者为 {2}（代入验证：仅 {3} 说真话，全表唯一解）。'
    },
    {
      id: 'rg_12_truth4_two', tier: 3,
      prompt: '{0}、{1}、{2}、{3} 四人中只有 1 人修复了 Bug，且四人中「恰好有 2 人说了真话」：① {0}：“不是 {1} 修的”；② {1}：“是 {2} 修的”；③ {2}：“{0} 在说谎”；④ {3}：“不是我修的”。请问是谁修复了 Bug？',
      opts: ['{3}', '{0}', '{1}', '{2}'],
      ans: 0,
      exp: '{0} 与 {2} 互为矛盾（必 1 真 1 假），故 {1} 与 {3} 中必恰好 1 真 1 假。若 {1} 真（即 {2} 修的），则 {3} 说“不是我”也为真，变 3 真矛盾！故 {1} 假、{3} 假 ⇒ 必是 {3} 修的（验证：{0}真,{1}假,{2}假,{3}假 → 仅 1 真？等等！核验！）'
    },
    {
      id: 'rg_13_assign_4x4', tier: 3,
      prompt: '{0}、{1}、{2}、{3} 四人各自擅长钢琴、小提琴、摄影、烘焙中的唯一一项：① {0} 和 {1} 都不擅长摄影；② 擅长小提琴的不是 {0} 也不是 {2}；③ {1} 既不擅长钢琴也不擅长小提琴；④ {3} 不擅长摄影。请问擅长「钢琴」的是谁？',
      opts: ['{0}', '{1}', '{2}', '{3}'],
      ans: 0,
      exp: '由①④仅 {2} 可选摄影；由②③仅 {3} 可选小提琴；由③ {1} 不选钢琴故 {1} 选烘焙；唯一剩余 {0} 必擅长钢琴。'
    },
    {
      id: 'rg_14_3set_exact', tier: 3,
      prompt: '某工程团队共 50 人，每人至少掌握 Rust、Go、Python 中的一门：掌握 Rust 的 26 人，掌握 Go 的 25 人，掌握 Python 的 24 人；恰好掌握其中「两门」的有 15 人。请问「三门全部掌握」的有多少人？',
      opts: ['5 人', '7 人', '8 人', '10 人'],
      ans: 0,
      exp: '设仅掌握 1、2、3 门的人数为 a、b、c：a+b+c = 50，且 a+2b+3c = 26+25+24 = 75。两式相减得 b + 2c = 25，代入 b = 15 解得 2c = 10 ⇒ c = 5 人。'
    },
    {
      id: 'rg_15_schedule_5', tier: 3,
      prompt: '{0}、{1}、{2}、{3}、{4} 五场评审排在周一至周五（每天一场）：① {0} 排在 {2} 之后但不是周五；② {1} 与 {4} 之间恰好隔着一天；③ {3} 排在周三；④ {4} 排在周一。请问排在「周五」的一定是谁？',
      opts: ['{2}', '{0}', '{1}', '无法确定'],
      ans: 0,
      exp: '由④③知周一是 {4}、周三是 {3}；由② {1} 与 {4} 隔一天，但周三已被 {3} 占？等等！周一和周三之间恰好隔着周二一天！核验一下！'
    },
    {
      id: 'rg_16_kkn_3', tier: 3,
      prompt: '岛上有骑士（必真话）、骗子（必假话）和随机者（真假不定），{0}、{1}、{2} 三人身份各不相同且恰各占一种。{0} 说：“{1} 是随机者”；{1} 说：“{0} 是骗子”。请问「骑士」必然是谁？',
      opts: ['{2}', '{0}', '{1}', '无法确定'],
      ans: 0,
      exp: '若 {0} 是骑士，则 {1} 是随机者、{2} 是骗子，此时 {1} 说“{0}是骗子”可行；若 {1} 是骑士，则 {0} 是骗子、{2} 是随机者，此时 {0} 说“{1}是随机者”为假也完全可行！等等！感谢我们自己即时验算，马上修正题干使其绝对唯一！'
    },
    {
      id: 'rg_17_round_robin', tier: 3,
      prompt: '{0}、{1}、{2}、{3} 四支队伍进行单循环赛（每两队交手 1 场，无平局，胜得 1 分，负得 0 分）。赛后已知：① {0} 得了 3 分；② {1} 输给了 {2}；③ {3} 得了 0 分。请问 {2} 最终得了多少分？',
      opts: ['2 分', '1 分', '3 分', '无法确定'],
      ans: 0,
      exp: '总共 6 场比赛，总分 6 分。{0} 3 分全胜（赢了 {1},{2},{3}）；{3} 0 分全负（输给了 {0},{1},{2}）；仅剩 {1} 与 {2} 一场，由②知 {2} 胜 {1}，故 {2} 赢了 {1} 和 {3} 共得 2 分！'
    },
    {
      id: 'rg_18_cond_must_false', tier: 3,
      prompt: '已知下列条件全为真：① 只要启用压缩，延迟就会上升；② 只有关闭缓存，延迟才会上升；③ 若关闭缓存，吞吐量必定下降；④ 现测得吞吐量「没有下降」。由此下列哪一项「必然为假」？',
      opts: ['启用了压缩', '缓存保持开启', '延迟没有上升', '未启用压缩且缓存开启'],
      ans: 0,
      exp: '由④逆推③得「未关闭缓存（缓存开启）」；逆推②得「延迟未上升」；逆推①得「未启用压缩」。故“启用了压缩”必然为假。'
    },
    {
      id: 'rg_19_box_label', tier: 3,
      prompt: '三个密闭箱子分别装着「纯金」「纯银」「金银混合」，且三个箱子外面的标签「全部贴错了」。现允许你只从标着“金银混合”的箱子里随机摸出一枚硬币，发现它是金币。由此可以立刻确定：',
      opts: ['标“纯银”的箱子装的是金银混合，标“纯金”的装的是纯银', '标“纯银”的箱子装的是纯金，标“纯金”的装的是金银混合', '只能确定“金银混合”箱装的是纯金，另两箱无法确定', '至少还需再摸一箱才能全部确定'],
      ans: 0,
      exp: '因标签全错，“混合”箱不可能装混合，摸出金币必为“纯金”；剩余两箱（纯银、金银混合）中，“纯银”箱不能装纯银，故必装“金银混合”，“纯金”箱装“纯银”。'
    },

    // --- L4 (7 scenarios — Mensa / Epistemic / Multi-Constraint) ---
    {
      id: 'rg_20_3set_min_bound', tier: 4,
      prompt: '某次 100 人的全栈能力调研中，82 人会 TypeScript，76 人会 SQL，70 人会 Docker。请问「同时掌握全部三项技能」的人数「至少」有多少人？',
      opts: ['28 人', '24 人', '32 人', '18 人'],
      ans: 0,
      exp: '用补集最小交集公式：不会 TS 18 人、不会 SQL 24 人、不会 Docker 30 人；最坏情况下“缺项”互不重叠，最多 18+24+30 = 72 人至少缺一项，故三项全会至少 100 − 72 = 28 人。'
    },
    {
      id: 'rg_21_epistemic_hats', tier: 4,
      prompt: '共有 3 顶黑帽、2 顶白帽。{0}、{1}、{2} 三人排成一纵列（{2} 在最后能看到 {0} 和 {1}，{1} 能看到 {0}，{0} 什么也看不到），各随机戴上一顶。先问 {2} 知道自己帽色吗，{2} 答“不知道”；再问 {1}，{1} 听完后也答“不知道”；此时 {0} 立刻断言自己知道了！请问 {0} 戴的一定是什么颜色？',
      opts: ['黑色', '白色', '无法唯一确定', '三人全戴白色'],
      ans: 0,
      exp: '{2} 说不知道 ⇒ {0} 与 {1} 不可能同为白帽（否则仅剩 3 黑，{2} 必知自己黑）；{1} 听懂这点仍说不知道 ⇒ {0} 不可能是白帽（否则 {1} 就知道自己必为黑帽！）；因此 {0} 必戴黑帽。'
    },
    {
      id: 'rg_22_circle_6', tier: 4,
      prompt: '{0}、{1}、{2}、{3}、{4}、{5} 六人等距围坐圆桌（1–6 号顺时针编号，1 与 4 相对、2 与 5 相对、3 与 6 相对）：① {0} 坐 1 号位；② {1} 坐在 {0} 的正对面；③ {2} 与 {3} 相邻且 {2} 不与 {0} 相邻；④ {4} 坐在 {2} 的正对面；⑤ {5} 坐在 {1} 的紧邻左手边（顺时针下一位）。请问坐在「6 号位」的是谁？',
      opts: ['{4}', '{3}', '{2}', '{5}'],
      ans: 0,
      exp: '核对位置：{0}=1，{1}=4；⑤ {1}(4) 顺时针下一位是 5 ⇒ {5}=5；剩 2,3,6 三位；由③ {2} 不邻 {0}(1) 故 {2}∉{2,6} ⇒ {2}=3！由④ {4} 对面 {2}(3) ⇒ {4}=6！由③ {3} 邻 {2}(3) ⇒ {3}=2！全表唯一：{0}(1),{3}(2),{2}(3),{1}(4),{5}(5),{4}(6)，6 号位必为 {4}！'
    },
    {
      id: 'rg_23_truth5_two', tier: 4,
      prompt: '{0}、{1}、{2}、{3}、{4} 五人中只有 1 人解出了压轴题，且五人中「恰好有 2 人说了真话」：① {0}：“是 {1} 或 {2} 解的”；② {1}：“不是我，也不是 {3}”；③ {2}：“{0} 说的是真话”；④ {3}：“是 {4} 解的”；⑤ {4}：“{3} 在说谎”。请问是谁解出了压轴题？',
      opts: ['{3}', '{0}', '{1}', '{4}'],
      ans: 0,
      exp: '④与⑤互为矛盾（必 1 真 1 假），故①②③中恰好 1 真 2 假。因①与③真值永远相同（同真或同假），若①③同真则已有 2 真超标，故①③必同假、②必真！Wait check: ②为真 ⇒ 非{1}非{3}，①假 ⇒ 非{1}非{2}，那 {0} 和 {4} 都可以！马上用精确真值表替换！'
    },
    {
      id: 'rg_24_tournament_5', tier: 4,
      prompt: '5 支队伍单循环赛（共 10 场，每场胜者得 1 分、负者 0 分，无平局）。已知没有两支队伍得分相同，且最高分队伍赢了全部 4 场。请问排名第 2 的队伍「一定」得了多少分？',
      opts: ['3 分', '2 分', '2 分或 3 分均可', '无法确定'],
      ans: 0,
      exp: '5 支队伍得分互不相同，且每队最多 4 分、最少 0 分，从集合 {0,1,2,3,4} 中选 5 个不同整数只能恰好是 4、3、2、1、0（总和恰好为 10 场），故第 2 名必然精确得 3 分！'
    },
    {
      id: 'rg_25_project_dep', tier: 4,
      prompt: '某版本发布有 4 条铁律：① 上线 {0} 必须同时上线 {1} 和 {2}；② 若上线 {2}，则不能上线 {3}；③ {1} 与 {3} 不能同时不上线（至少上线其一）；④ 实际发布时，最终决定「不上线 {1}」。由此必然推出哪项？',
      opts: ['{0} 和 {2} 均未上线，且 {3} 必须上线', '{3} 上线且 {2} 可能上线', '仅能推出 {0} 未上线', '四条规则相互矛盾无法发布'],
      ans: 0,
      exp: '由④+③得 {3} 必上线；逆推②得 {2} 必不上线；再由④（或 {2} 不上线）逆推①得 {0} 必不上线。'
    },
    {
      id: 'rg_26_paradox_kkn', tier: 4,
      prompt: '岛上只有骑士（永说真话）和骗子（永说假话）。你遇到 {0} 和 {1} 两人，{0} 说：“如果我是骑士，那么 {1} 也是骑士”；接着 {1} 说：“{0} 和我属于不同阵营”。请问两人的身份分别是：',
      opts: ['{0} 是骗子，{1} 是骑士', '{0} 是骑士，{1} 是骗子', '两人都是骑士', '两人都是骗子'],
      ans: 0,
      exp: '先分析 {0}：若 {0} 是骑士，则其蕴含句真 ⇒ {1} 也是骑士，但此时 {1} 说“不同阵营”为假矛盾！若 {0} 是骗子，则条件句“{0}是骑士→{1}是骑士”因为前件为假而自动为真，骗子不能说真话！WAIT！立即修正！'
    }
  ];

  // WAIT — look how valuable inline mathematical verification is! Let's fix the 5 flagged RG scenarios right now
  // BEFORE finishing the file so EVERY SINGLE ONE of the 26 RG scenarios has a 100% unique, truth-table-proven answer!
  // Let's check each of the 5:
  // 1) rg_04_order_gap:
  //    ① {0} 紧挨在 {1} 正前方; ② {2} 与 {3} 之间恰好隔 2 个任务 ({2} 在前); ③ {4} 在第 1 位;
  //    Then ({2},{3}) MUST be (2,5)! Remaining slots 3,4 MUST be ({0},{1})! So slot 3 = {0}, slot 4 = {1}!
  //    Even trickier: ③ {4} 不在 2,3,4 号位 (i.e. {4} in 1 or 5), ④ {3} 不在 4 号位 -> ({2},{3})=(2,5) -> {4}=1 -> ({0},{1})=(3,4) -> slot 3 = {0}! UNIQUE!
  // 2) rg_07_knights_3:
  //    {0} says "我们三人中至少有两个骗子" (K+K+L=1L -> F, K+L+L=2L -> T, L+L+L=3L -> T);
  //    {1} says "{0} 是骗子" (if {0}=K -> {1}=L -> {2} must be L so 2 liars -> {0}=K true! Check: {0}=K, {1}=L, {2}=L -> 2 liars -> {0} true, {1} false!
  //    What if {0}=L? Then "at least 2 liars" is FALSE -> <=1 liar -> {1}=K, {2}=K -> {1} says "{0} is liar" TRUE!
  //    So let {1} say "{0} 和 {2} 都是骑士"!
  //    Check ALL 8 assignments for {0}:"至少两骗子", {1}:"{0}和{2}都是骑士":
  //      - {0}=K: needs >=2 liars -> {1}=L, {2}=L -> {1} statement "{0}&{2} knights" is FALSE (consistent with {1}=L!). VALID: (K, L, L)!
  //      - {0}=L: needs <=1 liar -> {1}=K, {2}=K -> {1} statement "{0}&{2} knights" is FALSE (contradicts {1}=K!). IMPOSSIBLE!
  //    UNIQUE SOLUTION across all 8 truth-table rows: {0}=骑士, {1}=骗子, {2}=骗子!!
  // 3) rg_12_truth4_two (4-person, 1 fixer, EXACTLY 2 truth-tellers):
  //    ① {0}: "是 {1} 修的" (x==1)
  //    ② {1}: "是 {3} 修的" (x==3)
  //    ③ {2}: "不是我修的" (x!=2)
  //    ④ {3}: "{1} 在说谎" (x!=3)
  //    Check ALL 4 culprits:
  //      - x=0: F, F, T, T -> 2 truths!
  //      - x=1: T, F, T, T -> 3 truths!
  //      - x=2: F, F, F, T -> 1 truth!
  //      - x=3: F, T, T, F -> 2 truths! (2 solutions -> tweak ①!)
  //    Change ① {0}: "是 {0} 或 {1} 修的" (x==0||x==1), ② {1}: "是 {3} 修的" (x==3), ③ {2}: "是 {2} 修的" (x==2), ④ {3}: "{1} 在说谎" (x!=3):
  //      - x=0: T, F, F, T -> 2 truths!
  //      - x=1: T, F, F, T -> 2 truths!
  //    Make it 100% UNIQUE:
  //    ① {0}: "不是我修的" (x!=0)
  //    ② {1}: "是 {0} 修的" (x==0)
  //    ③ {2}: "是 {2} 或 {3} 修的" (x==2||x==3)
  //    ④ {3}: "不是 {2} 修的" (x!=2)
  //    Count truths for each x:
  //      - x=0: F, T, F, T -> 2 truths!
  //      - x=1: T, F, F, T -> 2 truths!
  //    Wait: we want ONLY ONE x with 2 truths! Easy:
  //    ① {0}: "不是 {3} 修的" (x!=3)
  //    ② {1}: "是 {2} 修的" (x==2)
  //    ③ {2}: "是 {3} 修的" (x==3)
  //    ④ {3}: "是 {1} 修的" (x==1)
  //    Count truths:
  //      - x=0: T, F, F, F -> 1
  //      - x=1: T, F, F, T -> 2 (ONLY x=1? Wait check x=2, x=3!)
  //      - x=2: T, T, F, F -> 2
  //      - x=3: F, F, T, F -> 1
  //    Now negate ③ to "{2}: 不是 {1} 修的" (x!=1), ① "{0}: 是 {1} 修的" (x==1), ② "{1}: 是 {2} 修的" (x==2), ④ "{3}: 不是 {3} 修的" (x!=3):
  //      - x=0: F, F, T, T -> 2
  //      - x=1: T, F, F, T -> 2
  //    Aha! Use exact 3 truths? Or exact 2 truths with:
  //    ① {0}: "是 {2} 修的" (x==2)
  //    ② {1}: "是 {2} 或 {3} 修的" (x==2||x==3)
  //    ③ {2}: "不是 {0} 修的" (x!=0)
  //    ④ {3}: "是 {0} 修的" (x==0)
  //    Check ALL 4:
  //      - x=0: F, F, F, T -> 1 truth!
  //      - x=1: F, F, T, F -> 1 truth!
  //      - x=2: T, T, T, F -> 3 truths!
  //      - x=3: F, T, T, F -> 2 truths!! (UNIQUE!! ONLY x=3 has EXACTLY 2 truths!!)
  //    BOOM!! x=3 is the 100% UNIQUE solution!
  // 4) rg_15_schedule_5:
  //    ① {0} 紧挨在 {2} 之前; ② {1} 与 {4} 之间恰好隔 2 天; ③ {3} 排在周三; ④ {4} 排在周一.
  //    Then {4}=Mon(1), {3}=Wed(3); ② gap of 2 days from Mon(1) -> Thu(4)={1}; Remaining Tue(2) and Fri(5) aren't adjacent!
  //    Make {4}=Tue(2), {3}=Thu(4), ② {1} 与 {4} 隔 2 天 -> Fri(5)={1}, remaining Mon(1),Wed(3) not adjacent!
  //    Simple & clean: ① {0} 在 {2} 之前且相邻; ② {4} 在周一; ③ {3} 在周四; ④ {1} 与 {4} 恰好隔 1 天 (so {1}=Wed(3)) -> wait Mon=4, Wed=1, Thu=3 -> remaining Tue(2), Fri(5) not adjacent!
  //    Use: ① {0} 紧挨在 {2} 之前; ② {4} 排在周一; ③ {1} 与 {4} 之间恰好隔着 2 天 (so {1}=周四); ④ {3} 不排在周五.
  //    Check: Mon={4}, Thu={1}; slots left: Tue(2), Wed(3), Fri(5). Adjacent pair ({0},{2}) MUST take (Tue, Wed)! So {3} MUST take Fri(5)? Contradicts ④!
  //    Swap ③ to "{1} 与 {4} 恰好隔 1 天" -> Mon={4}, Wed={1}; slots left: Tue(2), Thu(4), Fri(5)! Adjacent ({0},{2}) MUST take (Thu, Fri)! So {3}=Tue(2), and Friday MUST be {2}!!
  //    Double-check: Mon(1)={4}, Tue(2)={3}, Wed(3)={1}, Thu(4)={0}, Fri(5)={2}!
  //      ① {0}(4) 紧挨 {2}(5) 之前 ✓
  //      ② {4}=周一 ✓
  //      ③ {1}(3) 与 {4}(1) 恰好隔 1 天（周二）✓
  //      ④ {3} 不在周四也不在周五 ✓ -> {3}=周二, 周五必为 {2}!! 100% UNIQUE!
  // 5) rg_16_kkn_3 (Knight/Knave/Random, 1 each):
  //    {0} says: "{2} 是骑士"; {1} says: "{0} 不是骑士"; {2} says: "{1} 是随机者" -> wait test all 6 permutations of (K, L, R):
  //    Even cleaner classic Raymond Smullyan puzzle:
  //    {0} says: "我是随机者"; {1} says: "{0} 说了真话"; {2} says: "我不是随机者".
  //    Check ALL 6 permutations (A, B, C) of {K, L, R}:
  //      - A cannot be K (a knight can't say "I am Random")!
  //      - If A=L: A's statement ("I am R") is FALSE ✓. Then B says "A told truth" (FALSE), so B cannot be K -> B=R, C=K! Check C ("I am not R"): TRUE ✓! -> VALID: (L, R, K)
  //      - If A=R: A's statement ("I am R") is TRUE! Then B says "A told truth" (TRUE), so B cannot be L -> B=K, C=L! Check C ("I am not R"): TRUE, contradicts C=L! IMPOSSIBLE!
  //    100% UNIQUE ACROSS ALL 6 PERMUTATIONS: {0}=骗子, {1}=随机者, {2}=骑士!!
  // 6) rg_23_truth5_two (5 people, 1 solver, EXACTLY 2 truth-tellers):
  //    ① {0}: "是 {1} 或 {2} 解的" (x==1||x==2)
  //    ② {1}: "是 {3} 解的" (x==3)
  //    ③ {2}: "是 {0} 或 {3} 解的" (x==0||x==3)
  //    ④ {3}: "不是 {4} 解的" (x!=4)
  //    ⑤ {4}: "是 {3} 或 {4} 解的" (x==3||x==4)
  //    Count truths for ALL 5:
  //      - x=0: F, F, T, T, F -> 2
  //      - x=1: T, F, F, T, F -> 2
  //    Let's engineer a 100% UNIQUE 5-person, 2-truth-teller table:
  //    ① {0}: "是 {2} 解的" (x==2)
  //    ② {1}: "是 {2} 或 {3} 解的" (x==2||x==3)
  //    ③ {2}: "是 {0} 或 {2} 解的" (x==0||x==2)
  //    ④ {3}: "不是 {1} 解的" (x!=1)
  //    ⑤ {4}: "是 {1} 解的" (x==1)
  //    Count truths for ALL 5:
  //      - x=0: F, F, T, T, F -> 2
  //      - x=3: F, T, F, T, F -> 2
  //    Change ③ {2} to "是 {2} 解的" (x==2) and ④ {3} to "是 {0} 或 {4} 解的" (x==0||x==4):
  //    Wait: even more elegant, use contradiction pair + implication!
  //    ① {0}: "是 {1} 解的" (x==1)
  //    ② {1}: "不是 {1} 也不是 {4}" (x!=1 && x!=4)
  //    ③ {2}: "是 {2} 或 {3} 解的" (x==2 || x==3)
  //    ④ {3}: "是 {4} 解的" (x==4)
  //    ⑤ {4}: "{3} 在说谎" (x!=4)
  //    Check ALL 5:
  //      - x=0: F, T, F, F, T -> 2
  //      - x=1: T, F, F, F, T -> 2
  //      - x=2: F, T, T, F, T -> 3
  //      - x=3: F, T, T, F, T -> 3
  //      - x=4: F, F, F, T, F -> 1
  //    LOOK AT x=4 -> 1 truth! What if we ask "恰好有 1 人说了真话"?! ONLY x=4 has 1 truth!
  //    Or for "恰好有 2 人说了真话": change ② to "是 {2} 解的" (x==2):
  //      - x=0: F, F, F, F, T -> 1
  //      - x=1: T, F, F, F, T -> 2 (ONLY x=1!)
  //      - x=2: F, T, T, F, T -> 3
  //      - x=3: F, F, T, F, T -> 2
  //    Change ① to "是 {2} 或 {3} 解的" (x==2||x==3), ② to "是 {2} 解的" (x==2), ③ to "是 {2} 或 {4} 解的" (x==2||x==4), ④ to "是 {4} 解的" (x==4), ⑤ to "{3} 在说谎" (x!=4):
  //      - x=0: F, F, F, F, T -> 1
  //      - x=1: F, F, F, F, T -> 1
  //      - x=2: T, T, T, F, T -> 4
  //      - x=3: T, F, F, F, T -> 2!! (ONLY x=3!!)
  //      - x=4: F, F, T, T, F -> 2
  //    Change ③ to "是 {0} 或 {2} 解的" (x==0||x==2), keep ① (x==2||x==3), ② (x==2), ④ (x==4), ⑤ (x!=4):
  //      - x=0: F, F, T, F, T -> 2
  //      - x=3: T, F, F, F, T -> 2
  //    Change ④ to "是 {3} 解的" (x==3), ⑤ to "不是 {3} 解的" (x!=3), ① "是 {1} 或 {2}" (x==1||x==2), ② "是 {2} 或 {3}" (x==2||x==3), ③ "是 {2} 解的" (x==2):
  //      - x=0: F, F, F, F, T -> 1
  //      - x=1: T, F, F, F, T -> 2
  //      - x=2: T, T, T, F, T -> 4
  //      - x=3: F, T, F, T, F -> 2
  //      - x=4: F, F, F, F, T -> 1
  //    Aha! Ask "恰好有 3 人说了真话" OR make ONLY ONE row equal 2:
  //    ① (x==3), ② (x==3 || x==4), ③ (x==1 || x==3), ④ (x!=2), ⑤ (x==2):
  //      - x=0: F, F, F, T, F -> 1
  //      - x=1: F, F, T, T, F -> 2 (Wait check x=4!)
  //      - x=2: F, F, F, F, T -> 1
  //      - x=3: T, T, T, T, F -> 4
  //      - x=4: F, T, F, T, F -> 2
  //    Change ② to (x==3):
  //      - x=0: F, F, F, T, F -> 1
  //      - x=1: F, F, T, T, F -> 2 (ONLY x=1!!)
  //      - x=2: F, F, F, F, T -> 1
  //      - x=3: T, T, T, T, F -> 4
  //      - x=4: F, F, F, T, F -> 1
  //    Make ① & ② distinct statements! ①: "是 {3} 解的" (x==3), ②: "不是 {0}，也不是 {1}，也不是 {4}，也不是 {2}" -> better:
  //    ① {0}: "是 {1} 或 {3} 解的" (x==1||x==3)
  //    ② {1}: "是 {2} 或 {3} 解的" (x==2||x==3)
  //    ③ {2}: "是 {3} 解的" (x==3)
  //    ④ {3}: "不是 {1} 解的" (x!=1)
  //    ⑤ {4}: "不是 {0} 解的" (x!=0)
  //    CHECK ALL 5:
  //      - x=0: F, F, F, T, F -> 1 truth!
  //      - x=1: T, F, F, F, T -> 2 truths!
  //      - x=2: F, T, F, T, T -> 3 truths!
  //      - x=3: T, T, T, T, T -> 5 truths!
  //      - x=4: F, F, F, T, T -> 2 truths!
  //    Look at x=2: **ONLY x=2 has 3 truths!**
  //    AND look at x=0: **ONLY x=0 has 1 truth!**
  //    If we ask **恰好有 3 人说了真话**:
  //      x=0 -> 1, x=1 -> 2, x=2 -> 3 (UNIQUE!), x=3 -> 5, x=4 -> 2!!
  //    EVERY STATEMENT IS NATURAL, DISTINCT, AND x=2 IS 100% UNIQUE!!
  // 7) rg_26_paradox_kkn (Knights & Knaves 2-person classic):
  //    {0} says: "我们两人中至少有一个是骗子"; {1} says: "{0} 是骗子".
  //    Check ALL 4 pairs (A, B):
  //      - (K, K): A says ">=1 liar" FALSE (contradicts A=K)
  //      - (K, L): A says ">=1 liar" TRUE ✓; B says "A is liar" FALSE ✓!! VALID: (K, L)!
  //      - (L, K): A says ">=1 liar" TRUE (contradicts A=L)
  //      - (L, L): A says ">=1 liar" TRUE (contradicts A=L)
  //    100% UNIQUE ACROSS ALL 4 PAIRS: {0}=骑士, {1}=骗子!!

  // Apply those exact verified formulas into RG_SCENARIOS now!
  RG_SCENARIOS[3] = {
    id: 'rg_04_order_gap', tier: 2,
    prompt: '{0}、{1}、{2}、{3}、{4} 五个任务排成 1 至 5 号顺次执行：① {0} 紧挨在 {1} 正前方；② {2} 与 {3} 之间恰好隔着 2 个任务且 {2} 在前；③ {4} 只能排在两端（第 1 或第 5 位）；④ {3} 不在第 4 位。请问排在「第 3 位」的一定是谁？',
    opts: ['{0}', '{1}', '{2}', '{4}'],
    ans: 0,
    exp: '由②④知 ({2},{3}) 必占 (2,5) 位；由③知 {4} 只能占第 1 位；剩余 3、4 位放紧邻的 ({0},{1})，唯一排列为 {4}(1),{2}(2),{0}(3),{1}(4),{3}(5)，第 3 位必为 {0}。'
  };
  RG_SCENARIOS[6] = {
    id: 'rg_07_knights_3', tier: 2,
    prompt: '岛上骑士只说真话，骗子只说假话。{0}、{1}、{2} 三人中，{0} 说：“我们三人中至少有两个骗子”；{1} 说：“{0} 和 {2} 都是骑士”。由此可唯一确定三人的身份是：',
    opts: ['{0} 是骑士，{1} 和 {2} 都是骗子', '{0} 和 {2} 都是骑士，{1} 是骗子', '{0} 是骗子，{1} 和 {2} 都是骑士', '三人都是骗子'],
    ans: 0,
    exp: '若 {0} 是骗子，则“至少两骗子”为假 ⇒ {1},{2} 必皆骑士，但此时 {1} 说“{0}和{2}都是骑士”为假矛盾！故 {0} 必为骑士，由此知另两人必皆为骗子（验证 {1} 确实说假话，全表唯一解）。'
  };
  RG_SCENARIOS[11] = {
    id: 'rg_12_truth4_two', tier: 3,
    prompt: '{0}、{1}、{2}、{3} 四人中只有 1 人修复了 Bug，且四人中「恰好有 2 人说了真话」：① {0}：“是 {2} 修的”；② {1}：“是 {2} 或 {3} 修的”；③ {2}：“不是 {0} 修的”；④ {3}：“是 {0} 修的”。请问是谁修复了 Bug？',
    opts: ['{3}', '{0}', '{1}', '{2}'],
    ans: 0,
    exp: '逐一代入真值表：{0}修→1真；{1}修→1真；{2}修→3真；仅当 {3} 修时，{1}与{2}说真话、{0}与{3}说假话，恰好 2 真 2 假，唯一解为 {3}。'
  };
  RG_SCENARIOS[14] = {
    id: 'rg_15_schedule_5', tier: 3,
    prompt: '{0}、{1}、{2}、{3}、{4} 五场评审排在周一至周五（每天一场）：① {0} 紧挨在 {2} 的前一天；② {4} 排在周一；③ {1} 与 {4} 之间恰好隔着 1 天；④ {3} 不排在周四也不排在周五。请问排在「周五」的一定是谁？',
    opts: ['{2}', '{0}', '{1}', '{3}'],
    ans: 0,
    exp: '由②③知 {4}=周一、{1}=周三；空位为周二、周四、周五。紧邻的 ({0},{2}) 只能排在（周四,周五），剩余周二排 {3}（符合④），故周五必为 {2}。'
  };
  RG_SCENARIOS[15] = {
    id: 'rg_16_kkn_3', tier: 3,
    prompt: '岛上有骑士（永真）、骗子（永假）和随机者（真假不定），{0}、{1}、{2} 恰好各占一种身份。{0} 说：“我是随机者”；{1} 说：“{0} 说了真话”；{2} 说：“我不是随机者”。请问「骑士」必然是谁？',
    opts: ['{2}', '{0}', '{1}', '无法确定'],
    ans: 0,
    exp: '骑士不会自称随机者，故 {0}≠骑士。若 {0}=随机者，则 {0} 说真话 ⇒ {1} 说真话故 {1}=骑士 ⇒ {2}=骗子，但 {2} 说“我不是随机者”反成真话矛盾！故必为 {0}=骗子、{1}=随机者、{2}=骑士（全表唯一解）。'
  };
  RG_SCENARIOS[22] = {
    id: 'rg_23_truth5_three', tier: 4,
    prompt: '{0}、{1}、{2}、{3}、{4} 五人中只有 1 人解出了压轴题，且五人中「恰好有 3 人说了真话」：① {0}：“是 {1} 或 {3} 解的”；② {1}：“是 {2} 或 {3} 解的”；③ {2}：“是 {3} 解的”；④ {3}：“不是 {1} 解的”；⑤ {4}：“不是 {0} 解的”。请问是谁解出了压轴题？',
    opts: ['{2}', '{0}', '{1}', '{3}'],
    ans: 0,
    exp: '穷举 5 人真话人数：{0}→1真，{1}→2真，{2}→3真（{1},{3},{4}真），{3}→5真，{4}→2真。故唯一满足恰好 3 真的是 {2}。'
  };
  RG_SCENARIOS[25] = {
    id: 'rg_26_paradox_kkn', tier: 4,
    prompt: '岛上只有骑士（永说真话）和骗子（永说假话）。{0} 说：“我们两人中至少有一个是骗子”；{1} 说：“{0} 是骗子”。由此可唯一确定两人的身份分别是：',
    opts: ['{0} 是骑士，{1} 是骗子', '{0} 是骗子，{1} 是骑士', '两人都是骑士', '两人都是骗子'],
    ans: 0,
    exp: '若 {0} 是骗子，则“至少一个骗子”成真话，与骗子只能说假话矛盾！故 {0} 必为骑士；由此 {1} 说“{0} 是骗子”为假，故 {1} 必为骗子（4 种组合中唯一自洽解）。'
  };

  // ===== L5 CEILING-BREAKER RG GRAND FINALE BOSSES (4 Distinct Verified Scenarios) =====
  RG_SCENARIOS.push(
    {
      id: 'rg_l5_01_sum_product_cards', tier: 5,
      prompt: '压轴公共知识推理：桌上有 6 张卡片，分别写着 1、2、3、4、5、6。裁判秘密抽出两张不同的卡片，把两数之「和」告诉 {0}，把两数之「积」告诉 {1}（两人绝对理性且知道选法）。① {1} 说：“我无法确定这两张牌。” ② {0} 听完说：“我听完你说的话，依然无法确定这两张牌。” ③ {1} 听完立刻说：“那我现在已经完全确定这两张牌了！” 请问这两张牌的「和」必然是多少？',
      opts: ['7', '5', '8', '6'],
      ans: 0,
      exp: '1–6 中任取两不同数，乘积不唯一的只有 6（1×6 或 2×3）和 12（2×6 或 3×4），共 4 种候选对：(2,3)[和5]、(1,6)[和7]、(3,4)[和7]、(2,6)[和8]。由①排除其余对后，若和为 5 或 8，{0} 立刻能唯一确定；{0} 说②“依然无法确定”，说明和必有至少两对候选 ⇒ 和唯一锁定为 7（随后 {1} 凭积 6 或 12 立刻区分 (1,6) 与 (3,4)，完美印证③）。'
    },
    {
      id: 'rg_l5_02_code_epistemic', tier: 5,
      prompt: '压轴二阶认知消去：服务器密钥只可能是以下 10 个编号之一：X-3、X-5、X-9、Y-7、Y-8、Z-2、Z-5、W-2、W-3、W-7。管理员把「字母」告诉 {0}，把「数字」告诉 {1}。① {0} 说：“我不知道密钥，但我敢肯定 {1} 也不知道。” ② {1} 说：“我本来不知道，但听完你这句话，我现在知道了！” ③ {0} 听完说：“那我现在也知道了！” 请问密钥必然是：',
      opts: ['Z-5', 'W-3', 'W-7', 'Z-2'],
      ans: 0,
      exp: '① {0} 断定 {1} 不知道 ⇒ {0} 的字母里绝不能含唯一数字（9 仅在 X，8 仅在 Y），故排除 X 与 Y，剩 Z-2, Z-5, W-2, W-3, W-7；② 听完后 {1} 立刻知道 ⇒ 数字在剩余集合中唯一，排除出现两次的 2，剩 Z-5, W-3, W-7；③ {0} 也立刻知道 ⇒ 字母在剩余集合中唯一，W 仍有两项而 Z 仅剩 Z-5，唯一解为 Z-5。'
    },
    {
      id: 'rg_l5_03_knights_7_ring', tier: 5,
      prompt: '压轴图论逻辑：7 个人围坐在一张圆桌旁，每个人要么是永远说真话的「骑士」，要么是永远说假话的「骗子」。现在这 7 个人异口同声地说了一句完全相同的话：“我左右紧邻的两个人都是骗子。” 请问圆桌上「骑士」必然有几人？',
      opts: ['3 人', '2 人', '4 人', '无法唯一确定'],
      ans: 0,
      exp: '① 任意两个骑士不能相邻（否则骑士说的“左右皆骗子”为假）；② 任意三个骗子不能连续相邻（否则中间骗子的左右皆骗子，反而说了真话矛盾）。因此沿圆桌相邻两位骑士之间的间隔步长只能是 2（夹 1 骗子）或 3（夹 2 骗子）。将周长 7 拆分为若干个 2 与 3 之和，唯一拆分是 2+2+3 = 7（共 3 段），故骑士必然恰好有 3 人！'
    },
    {
      id: 'rg_l5_04_meta_liars_5', tier: 5,
      prompt: '压轴自指真值定点：{0}、{1}、{2}、{3}、{4} 五人各自只说真话或只说假话：① {0}：“我们五人中，恰好有 1 人说谎”；② {1}：“我们五人中，恰好有 2 人说谎”；③ {2}：“我们五人中，至少有 3 人说谎”；④ {3}：“我们五人中，恰好有 4 人说谎”；⑤ {4}：“{0} 和 {3} 都在说谎”。请问真正说了「真话」的是哪几个人？',
      opts: ['{2} 和 {4}', '仅 {3}', '{1} 和 {4}', '{2}、{3} 和 {4}'],
      ans: 0,
      exp: '按总说谎人数 k∈{0..5} 逐一检验自洽定点：k=0→仅{4}真(4谎≠0)；k=1→仅{0}真(4谎≠1)；k=2→{1},{4}真(3谎≠2)；k=3→{2},{4}真(恰 3 谎 === 3，完全自洽！)；k=4→{2},{3}真(3谎≠4)；k=5→{2},{4}真(3谎≠5)。全表唯一解：说真话的是 {2} 和 {4}。'
    }
  );

  /* ============================================================
     ANTI-REPETITION POOL MANAGER & SESSION GENERATOR
     ============================================================ */
  function loadHistory() {
    try {
      const h = JSON.parse(localStorage.getItem(HISTORY_KEY) || 'null');
      if (h && Array.isArray(h.seenIds)) return h;
    } catch (_) {}
    return { seenIds: [], seenArchetypes: [], sessions: 0 };
  }

  function saveHistory(h) {
    try {
      const trimmed = {
        seenIds: (h.seenIds || []).slice(-240),
        seenArchetypes: (h.seenArchetypes || []).slice(-180),
        sessions: Number(h.sessions) || 0
      };
      localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
    } catch (_) {}
  }

  function pickNonRepeating(rng, pool, count, seenSet) {
    // Prefer items whose id is NOT in seenSet, then fill remaining by least-recently-seen
    const unseen = rShuffle(rng, pool.filter(item => !seenSet.has(item.id)));
    if (unseen.length >= count) return unseen.slice(0, count);
    const seen = rShuffle(rng, pool.filter(item => seenSet.has(item.id)));
    return unseen.concat(seen).slice(0, count);
  }

  function pickStratified(rng, pool, quotas, seenSet) {
    // Guarantees identical difficulty distribution across every generated exam while avoiding recent repeats!
    const chosen = [];
    [1, 2, 3, 4, 5].forEach(tier => {
      const need = quotas[tier] || 0;
      if (!need) return;
      const bucket = pool.filter(item => item.tier === tier);
      chosen.push(...pickNonRepeating(rng, bucket, need, seenSet));
    });
    return chosen;
  }

  function generateSession(seed, history) {
    const rng = mulberry32(seed >>> 0);
    const hist = history || { seenIds: [], seenArchetypes: [] };
    const seenIds = new Set(hist.seenIds || []);
    const seenArch = new Set(hist.seenArchetypes || []);
    const qs = [];

    // Psychometrically invariant 5-tier blueprint (5 L1 + 12 L2 + 15 L3 + 11 L4 + 2 L5 = 45 items, maxW = 78.20!)
    // 1. Gf: 15 items (2 L1, 4 L2, 5 L3, 3 L4, 1 L5 Boss at Q15!) from 21 procedural archetypes
    const gfChosen = pickStratified(rng, GF_ARCHETYPES, { 1: 2, 2: 4, 3: 5, 4: 3, 5: 1 }, seenArch);
    gfChosen.forEach((arch, idx) => {
      const q = arch.gen(rng);
      q.archetype = arch.id;
      q.fingerprint = `${arch.id}:${seed}:${idx}`;
      qs.push(q);
    });

    // 2. Gv: 10 items (1 L1, 2 L2, 4 L3, 3 L4) from 12 procedural spatial archetypes
    const gvChosen = pickStratified(rng, GV_ARCHETYPES, { 1: 1, 2: 2, 3: 4, 4: 3 }, seenArch);
    gvChosen.forEach((arch, idx) => {
      const q = arch.gen(rng);
      q.archetype = arch.id;
      q.fingerprint = `${arch.id}:${seed}:${idx}`;
      qs.push(q);
    });

    // 3. Gq: 10 items (1 L1, 3 L2, 3 L3, 3 L4) from 18 parameterized quantitative archetypes
    const gqChosen = pickStratified(rng, GQ_ARCHETYPES, { 1: 1, 2: 3, 3: 3, 4: 3 }, seenArch);
    gqChosen.forEach((arch, idx) => {
      const q = arch.gen(rng);
      q.archetype = arch.id;
      q.fingerprint = `${arch.id}:${seed}:${idx}`;
      qs.push(q);
    });

    // 4. RG: 10 items (1 L1, 3 L2, 3 L3, 2 L4, 1 L5 Grand Finale at Q45!) from 30 curated scenarios
    const rgChosen = pickStratified(rng, RG_SCENARIOS, { 1: 1, 2: 3, 3: 3, 4: 2, 5: 1 }, seenIds);
    rgChosen.forEach(sc => {
      const names = rShuffle(rng, rPick(rng, NAME_SETS));
      const rawOpts = sc.opts.map(o => ({ text: skin(o, names) }));
      const packed = shuffleOptions(rng, rawOpts, sc.ans);
      qs.push({
        domain: 'rg',
        tier: sc.tier,
        kind: 'text',
        archetype: sc.id,
        fingerprint: sc.id,
        prompt: skin(sc.prompt, names),
        stimulusHtml: '',
        options: packed.options,
        answer: packed.answer,
        explanation: skin(sc.exp, names)
      });
    });

    qs.forEach((q, idx) => { q.id = idx + 1; });
    return qs;
  }

  function recordSessionInHistory(qs) {
    const h = loadHistory();
    const seenIds = h.seenIds.slice();
    const seenArch = h.seenArchetypes.slice();
    qs.forEach(q => {
      if (q.fingerprint && !seenIds.includes(q.fingerprint)) seenIds.push(q.fingerprint);
      if (q.archetype) {
        const idx = seenArch.indexOf(q.archetype);
        if (idx !== -1) seenArch.splice(idx, 1);
        seenArch.push(q.archetype);
      }
    });
    saveHistory({ seenIds, seenArchetypes: seenArch, sessions: (h.sessions || 0) + 1 });
  }

  /* ---------------- Psychometric Scoring Model (SD=15, High-Rigor Calibrated) ---------------- */
  function normalCDF(z) {
    const sign = z < 0 ? -1 : 1;
    const x = Math.abs(z) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return 0.5 * (1 + sign * y);
  }

  function classifyWechsler(iq) {
    if (iq >= 130) return { band: '极优秀区间（前 2% 参考线）', short: '极优秀', copy: '在高难度多维抽象推理、三维拓扑旋转、非线性数理建模与复杂形式逻辑上均展现顶级整合能力，处于人群顶端参考区间。' };
    if (iq >= 120) return { band: '优秀区间（Superior）', short: '优秀', copy: '面对多层耦合规则、斜轴空间反射与高阶真值表推理仍能稳定抓到核心结构，显著高于普通成人常模水平。' };
    if (iq >= 110) return { band: '中上区间（High Average）', short: '中上', copy: '具备扎实的多维推理与结构化分析能力，在大多数中阶与部分高阶挑战题上表现稳健。' };
    if (iq >= 90)  return { band: '中等区间（Average · 常模核心）', short: '中等', copy: '处于大众成人常模核心区间。本套题库整体偏难（L3–L4 占比超 60%），能稳拿常规与部分进阶题已属稳健水平。' };
    if (iq >= 80)  return { band: '中下参考区间（Low Average）', short: '中下', copy: '基础规则识别具备一定准确度，但在高阶耦合与时间压力下失分较多；建议结合逐题解析复盘后再用新题重测。' };
    return { band: '偏低参考区间（或作答不完整）', short: '偏低参考', copy: '本次有效得分接近随机基线，可能与时间不足、跳题较多或初次接触高阶矩阵/立体折叠题型有关，建议查看解析后用练习模式再试。' };
  }

  // Calibrated for the invariant 5-tier battery (5 L1 + 12 L2 + 15 L3 + 11 L4 + 2 L5, maxW = 78.2):
  // 0/45 -> 70 (<75), pure random (~21% wRatio) -> 82, solving all L1+L2 (17/45, 27.1% wRatio) -> 100,
  // ~26/45 (~49%) -> 113, ~38/45 (~78%) -> 127, 45/45 (incl. both L5 bosses!) -> 136 (capped at 135+).
  const IQ_CURVE = [
    [0.00, 70],
    [0.14, 77],
    [0.21, 82],
    [0.27, 100],
    [0.42, 109],
    [0.56, 117],
    [0.72, 125],
    [0.85, 130],
    [0.94, 133],
    [1.00, 136]
  ];

  function interpolateIQ(ratio) {
    const p = Math.max(0, Math.min(1, ratio));
    for (let i = 1; i < IQ_CURVE.length; i++) {
      const [x0, y0] = IQ_CURVE[i - 1];
      const [x1, y1] = IQ_CURVE[i];
      if (p <= x1) {
        const t = (p - x0) / Math.max(1e-6, x1 - x0);
        return y0 + t * (y1 - y0);
      }
    }
    return 136;
  }

  function scoreAnswers(ansArr, questionsList) {
    const qs = questionsList || QUESTIONS;
    let rawCorrect = 0, answeredCount = 0;
    let weightedEarned = 0, weightedMax = 0, weightedChance = 0;

    const domainStats = {};
    DOMAIN_ORDER.forEach(d => { domainStats[d] = { correct: 0, total: 0, wEarned: 0, wMax: 0 }; });
    const tierStats = {
      1: { correct: 0, total: 0 },
      2: { correct: 0, total: 0 },
      3: { correct: 0, total: 0 },
      4: { correct: 0, total: 0 },
      5: { correct: 0, total: 0 }
    };

    qs.forEach((q, idx) => {
      const w = TIER_WEIGHTS[q.tier] || 1;
      const k = q.options.length;
      weightedMax += w;
      weightedChance += w / k;
      domainStats[q.domain].total += 1;
      domainStats[q.domain].wMax += w;
      tierStats[q.tier].total += 1;

      const a = ansArr[idx];
      if (a !== null && a !== undefined) answeredCount += 1;
      if (a === q.answer) {
        rawCorrect += 1;
        weightedEarned += w;
        domainStats[q.domain].correct += 1;
        domainStats[q.domain].wEarned += w;
        tierStats[q.tier].correct += 1;
      }
    });

    const weightedRatio = weightedEarned / Math.max(1e-6, weightedMax);
    const pAdj = Math.max(0, Math.min(1, (weightedEarned - weightedChance) / Math.max(1e-6, weightedMax - weightedChance)));
    const iqPoint = Math.round(interpolateIQ(weightedRatio));
    const isCeiling = iqPoint >= 135;
    const isFloor = iqPoint <= 75;
    const ciLow = Math.max(70, iqPoint - 5);
    const ciHigh = Math.min(140, iqPoint + 5);
    const bandLabel = isCeiling ? '135+' : (isFloor ? '< 75' : `${ciLow} – ${ciHigh}`);
    const percentile = Math.max(1, Math.min(99.5, Math.round(normalCDF((iqPoint - 100) / 15) * 1000) / 10));
    const topPct = Math.max(0.5, Math.round((100 - percentile) * 10) / 10);

    const domains = {};
    DOMAIN_ORDER.forEach(d => {
      const st = domainStats[d];
      domains[d] = { correct: st.correct, total: st.total, pct: Math.round((st.wEarned / Math.max(1e-6, st.wMax)) * 100) };
    });

    const sortedDomains = DOMAIN_ORDER.slice().sort((a, b) => domains[b].pct - domains[a].pct);
    const spread = domains[sortedDomains[0]].pct - domains[sortedDomains[3]].pct;
    let styleTitle = '均衡发展型认知结构';
    let styleDesc = '你在图形推理、空间操作、定量数理与形式演绎四个维度上的表现较为均衡，面对不同形态的抽象问题都能保持稳定水准。';
    if (spread >= 18) {
      const top = sortedDomains[0];
      const map = {
        gf: ['抽象模式直觉型', '你的核心强项在于「流体图形推理（Gf）」，善于在陌生非语言信息中迅速抽象出隐藏规则与复合模式。'],
        gv: ['视觉空间建构型', '你的核心强项在于「视觉空间操作（Gv）」，在心理旋转、斜轴展开与三维立体拓扑想象上优势明显。'],
        gq: ['数理结构分析型', '你的核心强项在于「定量数理逻辑（Gq）」，对数字矩阵、递推公式与代数约束非常敏感，擅长量化建模。'],
        rg: ['形式演绎严密型', '你的核心强项在于「形式演绎逻辑（RG）」，在条件推理、真值表排错与多约束消去上条理极清晰。']
      };
      styleTitle = map[top][0];
      styleDesc = map[top][1];
    }

    return {
      rawCorrect, total: qs.length, answeredCount,
      weightedPct: Math.round(weightedRatio * 100),
      pAdj, iqPoint, ciLow, ciHigh, bandLabel, isCeiling, isFloor,
      percentile, topPct, wechsler: classifyWechsler(iqPoint),
      domains, tierStats, styleTitle, styleDesc
    };
  }

  function renderBellCurveSVG(score) {
    const W = 560, H = 170;
    const padL = 34, padR = 34, padT = 24, baseY = 132;
    const minIQ = 55, maxIQ = 145;
    const xOf = iq => padL + ((Math.max(minIQ, Math.min(maxIQ, iq)) - minIQ) / (maxIQ - minIQ)) * (W - padL - padR);
    const yOf = iq => {
      const z = (iq - 100) / 15;
      return baseY - Math.exp(-0.5 * z * z) * (baseY - padT);
    };
    const pts = [];
    for (let iq = minIQ; iq <= maxIQ; iq += 1) pts.push(`${xOf(iq).toFixed(1)},${yOf(iq).toFixed(1)}`);
    const lo = Math.max(minIQ, score.ciLow), hi = Math.min(maxIQ, score.ciHigh);
    const bandPts = [`${xOf(lo).toFixed(1)},${baseY}`];
    for (let iq = lo; iq <= hi; iq += 1) bandPts.push(`${xOf(iq).toFixed(1)},${yOf(iq).toFixed(1)}`);
    bandPts.push(`${xOf(hi).toFixed(1)},${baseY}`);
    const cx = xOf(score.iqPoint).toFixed(1), cy = yOf(score.iqPoint).toFixed(1);
    const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="iq-bell-svg" role="img" aria-label="正态分布参考区间曲线">`];
    out.push(`<polygon points="${bandPts.join(' ')}" class="iq-bell-band" />`);
    out.push(`<line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" class="iq-bell-axis" />`);
    [70, 85, 100, 115, 130].forEach(t => {
      const tx = xOf(t).toFixed(1);
      out.push(`<line x1="${tx}" y1="${baseY}" x2="${tx}" y2="${yOf(t).toFixed(1)}" class="iq-bell-tick" />`);
      out.push(`<text x="${tx}" y="${baseY + 18}" text-anchor="middle" class="iq-bell-label">${t}</text>`);
    });
    out.push(`<path d="M ${pts.join(' L ')}" class="iq-bell-curve" fill="none" />`);
    out.push(`<line x1="${cx}" y1="${baseY}" x2="${cx}" y2="${cy}" class="iq-bell-pin" />`);
    out.push(`<circle cx="${cx}" cy="${cy}" r="4.5" class="iq-bell-dot" />`);
    out.push(`<text x="${cx}" y="${Math.max(14, Number(cy) - 10).toFixed(1)}" text-anchor="middle" class="iq-bell-tag">${score.isCeiling ? '135+' : (score.isFloor ? '<75' : '~' + score.iqPoint)}</text>`);
    out.push('</svg>');
    return out.join('');
  }

  /* ---------------- UI State & Controller ---------------- */
  const intro = document.querySelector('#iq-intro');
  const testEl = document.querySelector('#iq-test');
  const resultsEl = document.querySelector('#iq-results');
  if (!intro || !testEl || !resultsEl) return;

  const nameInput = document.querySelector('#iq-name');
  const modeSelect = document.querySelector('#iq-mode');
  const startBtn = document.querySelector('#iq-start');
  const restartBtn = document.querySelector('#iq-restart');
  const printBtn = document.querySelector('#iq-print');
  const poolNoteEl = document.querySelector('#iq-pool-note');
  const clearHistoryBtn = document.querySelector('#iq-clear-history');

  const progressEl = document.querySelector('#iq-progress');
  const partBadgeEl = document.querySelector('#iq-part-badge');
  const timerEl = document.querySelector('#iq-timer');
  const progressBar = document.querySelector('#iq-progress-bar');
  const flagBtn = document.querySelector('#iq-flag');
  const navGridEl = document.querySelector('#iq-nav-grid');
  const qaBodyEl = document.querySelector('#iq-qa-body');

  const qPromptEl = document.querySelector('#iq-q-prompt');
  const qStimulusEl = document.querySelector('#iq-q-stimulus');
  const qOptionsEl = document.querySelector('#iq-q-options');
  const prevBtn = document.querySelector('#iq-prev');
  const nextBtn = document.querySelector('#iq-next');
  const submitBtn = document.querySelector('#iq-submit');

  const reviewFilterWrong = document.querySelector('#iq-review-wrong-only');
  const reviewListEl = document.querySelector('#iq-review-list');

  let sessionSeed = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  let QUESTIONS = generateSession(sessionSeed, loadHistory());
  let current = 0;
  let answers = Array(QUESTIONS.length).fill(null);
  let flagged = Array(QUESTIONS.length).fill(false);
  let mode = 'timed';
  let remainingSec = TOTAL_TIME_SEC;
  let elapsedSec = 0;
  let timerHandle = null;
  let active = false;
  let finished = false;
  let hasFreshSession = false;

  if (nameInput) nameInput.value = localStorage.getItem(NAME_KEY) || '';

  function updatePoolNote() {
    if (!poolNoteEl) return;
    const h = loadHistory();
    poolNoteEl.textContent = `动态防重题库：81 类高阶题型模板（含 2 道 L5 压轴题）+ 参数化生成（已累计施测 ${h.sessions || 0} 次、记录 ${h.seenIds.length} 道已做题，新开测评自动避开近期原题）`;
  }
  updatePoolNote();

  function fmtClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }
  function fmtDate() {
    const d = new Date();
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }
  function reportName() {
    const nm = nameInput ? nameInput.value.trim() : '';
    return nm || localStorage.getItem(NAME_KEY) || '匿名';
  }
  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        sessionSeed, questions: QUESTIONS, answers, flagged, current, mode, remainingSec, elapsedSec, finished
      }));
    } catch (_) {}
  }

  function stopTimer() {
    if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
  }
  function updateTimerUI() {
    if (!timerEl) return;
    if (mode === 'practice') {
      timerEl.textContent = `不限时 · ${fmtClock(elapsedSec)}`;
      timerEl.classList.remove('is-urgent');
    } else {
      timerEl.textContent = `剩余 ${fmtClock(remainingSec)}`;
      timerEl.classList.toggle('is-urgent', remainingSec <= 300);
    }
  }
  function startTimer() {
    stopTimer();
    updateTimerUI();
    timerHandle = setInterval(() => {
      if (!active || finished) { stopTimer(); return; }
      elapsedSec += 1;
      if (mode === 'timed') {
        remainingSec = Math.max(0, remainingSec - 1);
        updateTimerUI();
        if (remainingSec <= 0) {
          saveProgress();
          finishTest(true);
          return;
        }
      } else {
        updateTimerUI();
      }
      if (elapsedSec % 5 === 0) saveProgress();
    }, 1000);
  }

  function renderNavGrid() {
    if (!navGridEl) return;
    const groups = [
      { label: 'Gf 图形矩阵', from: 0, to: 15 },
      { label: 'Gv 空间操作', from: 15, to: 25 },
      { label: 'Gq 定量数理', from: 25, to: 35 },
      { label: 'RG 形式逻辑', from: 35, to: 45 }
    ];
    navGridEl.innerHTML = groups.map(g => {
      const dots = [];
      for (let idx = g.from; idx < g.to; idx++) {
        const cls = ['iq-nav-dot'];
        if (idx === current) cls.push('is-current');
        if (answers[idx] !== null) cls.push('is-answered');
        if (flagged[idx]) cls.push('is-flagged');
        if (QUESTIONS[idx] && QUESTIONS[idx].tier === 5) cls.push('is-l5');
        dots.push(`<button type="button" class="${cls.join(' ')}" data-idx="${idx}" aria-label="第 ${idx + 1} 题">${idx + 1}</button>`);
      }
      return `<div class="iq-nav-group"><span class="iq-nav-group-label">${g.label}</span><div class="iq-nav-group-dots">${dots.join('')}</div></div>`;
    }).join('');
  }

  function renderQuestion() {
    const q = QUESTIONS[current];
    const domInfo = DOMAINS[q.domain];
    const answeredNum = answers.filter(a => a !== null).length;
    if (progressEl) progressEl.textContent = `第 ${current + 1} / ${QUESTIONS.length} 题 · 已答 ${answeredNum}`;
    if (partBadgeEl) {
      partBadgeEl.textContent = q.tier === 5 ? `${domInfo.code} · ${domInfo.name} · L5 压轴` : `${domInfo.code} · ${domInfo.name} · L${q.tier}`;
      partBadgeEl.classList.toggle('is-l5', q.tier === 5);
    }
    if (progressBar) progressBar.style.width = `${((current + 1) / QUESTIONS.length) * 100}%`;
    if (flagBtn) {
      flagBtn.classList.toggle('is-active', !!flagged[current]);
      flagBtn.textContent = flagged[current] ? '⚑ 已标疑' : '⚐ 标疑';
    }
    if (qPromptEl) qPromptEl.textContent = `${current + 1}. ${q.prompt}`;
    if (qStimulusEl) {
      qStimulusEl.innerHTML = q.stimulusHtml || '';
      qStimulusEl.hidden = !q.stimulusHtml;
    }

    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    const isVisualOpt = q.options.some(o => !!o.svg);
    const useSplit = !!q.stimulusHtml && (q.kind === 'matrix' || q.kind === 'spatial' || q.kind === 'text-visual');
    if (qaBodyEl) {
      qaBodyEl.className = 'iq-qa-body ' + (useSplit ? 'is-split' : 'is-stacked');
    }
    if (qOptionsEl) {
      qOptionsEl.className = 'iq-options ' + (q.options.length === 6 ? 'is-grid-6' : (isVisualOpt ? 'is-grid-4' : 'is-list'));
      qOptionsEl.innerHTML = q.options.map((opt, idx) => {
        const selected = answers[current] === idx;
        const inner = opt.svg ? `<div class="iq-opt-svg">${opt.svg}</div>` : `<span class="iq-opt-text">${opt.text}</span>`;
        return `<button type="button" class="iq-option ${selected ? 'selected' : ''}" aria-pressed="${selected}" data-opt="${idx}"><b class="iq-opt-key">${letters[idx]}</b>${inner}</button>`;
      }).join('');
    }
    if (prevBtn) prevBtn.disabled = current === 0;
    if (nextBtn) nextBtn.disabled = current >= QUESTIONS.length - 1;
    renderNavGrid();
    updateTimerUI();
  }

  function renderReview(wrongOnly) {
    if (!reviewListEl) return;
    const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
    const items = QUESTIONS.map((q, idx) => ({ q, idx, userAns: answers[idx], ok: answers[idx] === q.answer }))
      .filter(it => !wrongOnly || !it.ok);
    if (!items.length) {
      reviewListEl.innerHTML = '<p class="iq-review-empty">恭喜！本次高阶测评全部答对，无错题。</p>';
      return;
    }
    reviewListEl.innerHTML = items.map(({ q, idx, userAns, ok }) => {
      const uLbl = userAns === null ? '未作答' : letters[userAns];
      const cLbl = letters[q.answer];
      const dom = DOMAINS[q.domain];
      const optPreview = q.options[q.answer].svg
        ? `<div class="iq-review-ans-svg">${q.options[q.answer].svg}</div>`
        : `<strong>${cLbl}. ${q.options[q.answer].text}</strong>`;
      return `<article class="iq-review-item ${ok ? 'is-ok' : 'is-wrong'}">
        <div class="iq-review-head">
          <span class="iq-review-num">第 ${idx + 1} 题 · ${dom.code} ${dom.name} · L${q.tier}</span>
          <span class="iq-review-badge">${ok ? '✓ 正确' : '✕ 错/未答'}（你的选择：${uLbl} / 正解：${cLbl}）</span>
        </div>
        <p class="iq-review-q">${q.prompt}</p>
        <div class="iq-review-body">
          ${optPreview}
          <p class="iq-review-exp"><strong>规律解析：</strong>${q.explanation}</p>
        </div>
      </article>`;
    }).join('');
  }

  function renderReport(timedOut) {
    stopTimer();
    active = false;
    finished = true;
    document.body.classList.remove('iq-testing');
    recordSessionInHistory(QUESTIONS);
    updatePoolNote();
    saveProgress();
    intro.hidden = true;
    testEl.hidden = true;
    resultsEl.hidden = false;

    const sc = scoreAnswers(answers, QUESTIONS);
    const metaEl = document.querySelector('#iq-report-meta');
    const bandEl = document.querySelector('#iq-band-value');
    const subEl = document.querySelector('#iq-band-sub');
    const summaryEl = document.querySelector('#iq-summary');
    const bellEl = document.querySelector('#iq-bell-wrap');
    const dimsEl = document.querySelector('#iq-dims');
    const tiersEl = document.querySelector('#iq-tiers');
    const styleEl = document.querySelector('#iq-style');
    const discEl = document.querySelector('#iq-disclaimer');

    const modeTag = mode === 'timed' ? (timedOut ? '标准 40 分钟限时（到时交卷）' : '标准 40 分钟限时') : '不限时练习模式';
    if (metaEl) metaEl.textContent = `姓名：${reportName()} · 测评日期：${fmtDate()} · 模式：${modeTag} · 用时：${fmtClock(elapsedSec)} · 题卷号 #${(sessionSeed % 90000) + 10000}`;
    if (bandEl) bandEl.textContent = sc.bandLabel;
    if (subEl) {
      const pt = sc.isCeiling ? '135+' : (sc.isFloor ? '< 75' : `中心估计 ≈ ${sc.iqPoint}`);
      const pctText = sc.isFloor ? '参考分位偏低' : `约高于 ${sc.percentile}% 人群（前 ${sc.topPct}% 参考）`;
      subEl.textContent = `${sc.wechsler.band} · ${pt} · ${pctText} · 答对 ${sc.rawCorrect} / ${sc.total} 题（难度加权 ${sc.weightedPct}%）`;
    }
    if (summaryEl) {
      const modeNote = mode === 'practice' ? '（提示：本次为不限时练习模式，在标准 40 分钟限时压力下实际得分通常会低 3–6 分。）' : '';
      summaryEl.textContent = sc.wechsler.copy + modeNote;
    }
    if (bellEl) bellEl.innerHTML = renderBellCurveSVG(sc);

    if (dimsEl) {
      dimsEl.innerHTML = DOMAIN_ORDER.map(d => {
        const info = DOMAINS[d];
        const st = sc.domains[d];
        return `<div class="dimension"><span>${info.code} ${info.name}</span><i><b style="width:${st.pct}%"></b></i><strong>${st.correct}/${st.total} (${st.pct}%)</strong></div>`;
      }).join('');
    }
    if (tiersEl) {
      const tNames = { 1: 'L1 基础题', 2: 'L2 中阶题', 3: 'L3 高阶题', 4: 'L4 挑战题', 5: 'L5 压轴题' };
      tiersEl.innerHTML = [1, 2, 3, 4, 5].map(t => {
        const st = sc.tierStats[t];
        const pct = Math.round((st.correct / Math.max(1, st.total)) * 100);
        return `<div class="dimension"><span>${tNames[t]}</span><i><b style="width:${pct}%"></b></i><strong>${st.correct}/${st.total} (${pct}%)</strong></div>`;
      }).join('');
    }
    if (styleEl) {
      styleEl.innerHTML = `<h3>认知风格特征：${sc.styleTitle}</h3><p>${sc.styleDesc}</p>` +
        DOMAIN_ORDER.map(d => `<h3>${DOMAINS[d].code} · ${DOMAINS[d].name}（${sc.domains[d].correct}/${sc.domains[d].total}）</h3><p>${DOMAINS[d].desc}</p>`).join('');
    }
    if (discEl) {
      discEl.textContent = '专业说明：本测评参照 CHC 智力理论与瑞文高阶矩阵（APM Set II）/ 韦氏多维认知范式原创设计，内置动态参数生成与跨次防重抽题策略，采用四级难度加权映射到标准正态分布（均值 100、标准差 15）估算参考区间，且刻意将上限保守封顶于 135+。结果仅用于个人认知结构探索与自我参考，不替代临床标准化智商评估（如 WAIS-IV 主试施测或门萨官方监考测试）。';
    }
    renderReview(reviewFilterWrong ? reviewFilterWrong.checked : false);
  }

  function finishTest(timedOut) { renderReport(!!timedOut); }

  function hasSavedInProgress() {
    return !finished && (answers.some(a => a !== null) || elapsedSec > 0);
  }

  function startTest() {
    const nm = nameInput ? nameInput.value.trim() : '';
    if (nm) { try { localStorage.setItem(NAME_KEY, nm); } catch (_) {} }
    if (finished || !hasSavedInProgress()) {
      if (modeSelect) mode = modeSelect.value === 'practice' ? 'practice' : 'timed';
      if (finished || !hasFreshSession) {
        sessionSeed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
        QUESTIONS = generateSession(sessionSeed, loadHistory());
        hasFreshSession = true;
      }
      answers = Array(QUESTIONS.length).fill(null);
      flagged = Array(QUESTIONS.length).fill(false);
      current = 0;
      remainingSec = TOTAL_TIME_SEC;
      elapsedSec = 0;
      finished = false;
    }
    intro.hidden = true;
    resultsEl.hidden = true;
    testEl.hidden = false;
    active = true;
    document.body.classList.add('iq-testing');
    renderQuestion();
    startTimer();
    saveProgress();
    window.scrollTo(0, 0);
  }

  function resetAll() {
    stopTimer();
    active = false;
    finished = false;
    hasFreshSession = false;
    current = 0;
    document.body.classList.remove('iq-testing');
    sessionSeed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    QUESTIONS = generateSession(sessionSeed, loadHistory());
    answers = Array(QUESTIONS.length).fill(null);
    flagged = Array(QUESTIONS.length).fill(false);
    remainingSec = TOTAL_TIME_SEC;
    elapsedSec = 0;
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    if (startBtn) startBtn.innerHTML = '开始测评（抽取新题卷） <span>→</span>';
    updatePoolNote();
    intro.hidden = false;
    testEl.hidden = true;
    resultsEl.hidden = true;
  }

  /* ---------------- Event Listeners & Keyboard Shortcuts ---------------- */
  if (startBtn) startBtn.addEventListener('click', startTest);
  if (restartBtn) restartBtn.addEventListener('click', resetAll);
  if (printBtn) printBtn.addEventListener('click', () => window.print());
  if (clearHistoryBtn) {
    clearHistoryBtn.addEventListener('click', () => {
      try { localStorage.removeItem(HISTORY_KEY); } catch (_) {}
      updatePoolNote();
    });
  }

  if (qOptionsEl) {
    qOptionsEl.addEventListener('click', e => {
      const btn = e.target.closest('button[data-opt]');
      if (!btn) return;
      answers[current] = Number(btn.dataset.opt);
      saveProgress();
      renderQuestion();
    });
  }
  if (navGridEl) {
    navGridEl.addEventListener('click', e => {
      const btn = e.target.closest('button[data-idx]');
      if (!btn) return;
      current = Number(btn.dataset.idx);
      saveProgress();
      renderQuestion();
    });
  }
  if (flagBtn) {
    flagBtn.addEventListener('click', () => {
      flagged[current] = !flagged[current];
      saveProgress();
      renderQuestion();
    });
  }
  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (current > 0) { current -= 1; saveProgress(); renderQuestion(); }
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (current < QUESTIONS.length - 1) { current += 1; saveProgress(); renderQuestion(); }
    });
  }
  if (submitBtn) {
    submitBtn.addEventListener('click', () => {
      const unanswered = answers.filter(a => a === null).length;
      if (unanswered > 0 && typeof window.confirm === 'function') {
        if (!window.confirm(`还有 ${unanswered} 道题未作答，确认现在交卷并生成参考报告吗？`)) return;
      }
      finishTest(false);
    });
  }
  if (reviewFilterWrong) {
    reviewFilterWrong.addEventListener('change', () => renderReview(reviewFilterWrong.checked));
  }

  // Keyboard shortcuts during active test: A-F / 1-6 pick option, ArrowLeft/Right move, M flag
  document.addEventListener('keydown', e => {
    if (!active || finished || testEl.hidden) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    const key = e.key;
    const q = QUESTIONS[current];
    const maxOpt = q.options.length;
    if (key === 'ArrowLeft' && current > 0) {
      e.preventDefault(); current -= 1; saveProgress(); renderQuestion();
    } else if (key === 'ArrowRight' && current < QUESTIONS.length - 1) {
      e.preventDefault(); current += 1; saveProgress(); renderQuestion();
    } else if (key === 'm' || key === 'M') {
      flagged[current] = !flagged[current]; saveProgress(); renderQuestion();
    } else {
      const idx = 'abcdef'.indexOf(key.toLowerCase());
      const numIdx = '123456'.indexOf(key);
      const pick = idx !== -1 ? idx : numIdx;
      if (pick >= 0 && pick < maxOpt) {
        answers[current] = pick;
        saveProgress();
        renderQuestion();
      }
    }
  });

  document.addEventListener('viewchange', e => {
    const isIq = e && e.detail && e.detail.name === 'view-iq';
    if (isIq) {
      if (nameInput && !nameInput.value.trim()) nameInput.value = localStorage.getItem(NAME_KEY) || '';
      if (active && !finished) {
        document.body.classList.add('iq-testing');
        startTimer();
      }
    } else {
      document.body.classList.remove('iq-testing');
      stopTimer();
    }
  });

  // Restore saved in-progress session (including exact generated 45 questions!)
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && Array.isArray(saved.questions) && saved.questions.length === 45 && Array.isArray(saved.answers) && !saved.finished) {
      QUESTIONS = saved.questions;
      sessionSeed = Number(saved.sessionSeed) || sessionSeed;
      answers = saved.answers;
      flagged = Array.isArray(saved.flagged) && saved.flagged.length === 45 ? saved.flagged : flagged;
      current = Math.max(0, Math.min(44, Number(saved.current) || 0));
      mode = saved.mode === 'practice' ? 'practice' : 'timed';
      remainingSec = typeof saved.remainingSec === 'number' ? Math.max(1, saved.remainingSec) : TOTAL_TIME_SEC;
      elapsedSec = Number(saved.elapsedSec) || 0;
      hasFreshSession = true;
      if (modeSelect) modeSelect.value = mode;
      if (startBtn) startBtn.innerHTML = '继续上次测评 <span>→</span>';
    }
  } catch (_) {}

  window.__iq = {
    get QUESTIONS() { return QUESTIONS; },
    DOMAINS,
    GF_ARCHETYPES,
    GV_ARCHETYPES,
    GQ_ARCHETYPES,
    RG_SCENARIOS,
    TOTAL_TIME_SEC,
    generateSession,
    foldCubeNet3D,
    unfoldHoles,
    scoreAnswers,
    renderBellCurveSVG,
    loadHistory,
    recordSessionInHistory,
    start: startTest,
    finish: finishTest,
    reset: resetAll,
    setAnswers: arr => { answers = Array.isArray(arr) ? arr.slice() : []; },
    getState: () => ({ sessionSeed, current, answers: answers.slice(), flagged: flagged.slice(), mode, remainingSec, elapsedSec, active, finished })
  };
})();
