import { useEffect, useRef } from 'react';
import { currentLang } from '../store.js';
import { formatNumber } from '../i18n.js';
import { sfx } from '../audio.js';
import { SIDE_VEC, dirBetween, pathConnections, stepOnto, laneForCell, gateIsOuter } from '../game/logic.js';
import { buildRoute, sampleRoute, trainTravel } from './route.js';
import { peekMotion, peekPieceOpacity } from './peek.js';
import { getSprites, getTrainSet, getRailSet, getPeekRailSet } from './sprites.js';
import { drawGateArt, LANE_PAINT } from './gateArt.js';
import { getVisualQuality, reduceVisualQuality } from './visualQuality.js';

// Strict top-down 2D board drawn on a canvas with the PNG sprites from art/.
// World units: 1 = one cell, x = east, y = south, origin = board centre.

// Merkin (display) / Vazirmatn (Persian glyphs, the new fonts have no Arabic letters). Merkin only has a regular weight.
const boardFont = (size) =>
  currentLang() === 'fa'
    ? `900 ${size}px "Merkin", "Vazirmatn Variable", system-ui, sans-serif`
    : `400 ${size}px "Merkin", "Cabin", "Trebuchet MS", system-ui, sans-serif`;

// Tunnel gates lie across their track. The gate plane also clips trains in motion.
const GATE_OUT = 0.17; // gate centre this far beyond the board edge (cells); the train is cut at this plane
const GATE_EXTENT = GATE_OUT + 0.27; // how far the gate reaches out from the edge, for the layout
const CAR_LEN = 0.84;
const CAR_GAP = 0.9;
export const TRAIN_LENGTH = CAR_GAP * 4;
const RUN_SPEED = 8; // cells per second
const RAIL_SNAP_MS = 230;
const CLUE_PULSE_MS = 330;
const PUFF_MS = 610;
const PARKED = 0.44;
const INTRO_STAGGER_MS = 85;
const RUN_RAMP = 0.38;
const RUN_SECONDS = 2.15;

// number badges: the glossy map-stage buttons (yellow = still counting, green = done, pink = too many)
const CLUE = {
  normal: { btn: 'btnYellow', stroke: '#fff6c9', fg: '#8a4b12' },
  ok: { btn: 'btnGreen', stroke: '#3f8f1c', fg: '#ffffff' },
  over: { btn: 'btnPink', stroke: '#b8304f', fg: '#ffffff' },
};
const CLUE_INK = '#0c2b47';
const TOP_READOUT_HEIGHT = 0.52;
const SIDE_READOUT_WIDTH = 0.62;
const lineState = (count, clue) => (count === clue ? 'ok' : count > clue ? 'over' : 'normal');

function layoutFor(level, W, H, reserveBottom, consoleFinish) {
  const { rows, cols } = level;
  const has = [false, false, false, false];
  for (const l of level.lanes) for (const g of [l.entry, l.exit]) if (gateIsOuter(level, g)) has[g.side] = true;
  // column numbers sit above the board, row numbers right of it; a tunnel on that side pushes them further out
  const topOffset = consoleFinish ? (has[0] ? 0.64 : 0.46) : (has[0] ? GATE_EXTENT + 0.62 : 0.82);
  const rightOffset = consoleFinish ? (has[1] ? 0.69 : 0.51) : (has[1] ? GATE_EXTENT + 0.62 : 0.82);
  const topClue = -rows / 2 - topOffset;
  const rightClue = cols / 2 + rightOffset;
  const minX = -cols / 2 - (has[3] ? GATE_EXTENT + 0.16 : 0.24);
  const maxX = rightClue + 0.4;
  const minY = topClue - 0.4;
  const maxY = rows / 2 + (has[2] ? GATE_EXTENT + 0.16 : 0.24);
  const availH = Math.max(80, H - reserveBottom);
  const pad = consoleFinish ? 5 : 12;
  const S = Math.max(10, Math.min((W - pad * 2) / (maxX - minX), (availH - pad * 2) / (maxY - minY), 100));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return { S, ox: W / 2 - cx * S, oy: availH / 2 - cy * S, topClue, rightClue };
}

const pieceTurns = (a, b) => {
  // straight: base is W-E
  if (b !== -1 && (a + 2) % 4 === b) return { kind: 'straight', k: a % 2 === 1 ? 0 : 1 };
  if (b === -1) return { kind: 'half', k: (a + 1) % 4 };
  // curve: base connects W(3) and N(0); a quarter turn clockwise moves W->N and N->E
  for (let k = 0; k < 4; k++) {
    const s = [(3 + k) % 4, k % 4];
    if (s.includes(a) && s.includes(b)) return { kind: 'curve', k };
  }
  return { kind: 'straight', k: 0 };
};

function drawTile(g, img, cx, cy, S, k, scale = 1) {
  g.save();
  g.translate(cx, cy);
  g.rotate((k * Math.PI) / 2);
  g.drawImage(img, (-S * scale) / 2, (-S * scale) / 2, S * scale, S * scale);
  g.restore();
}

// Twelve frames per row of the Rive CLI render. The final frame is transparent.
function drawMotion(g, sheet, row, progress, x, y, size) {
  if (!sheet || progress < 0 || progress >= 1) return;
  const frame = Math.floor(progress * 12);
  g.drawImage(sheet, frame * 72, row * 72, 72, 72, x - size / 2, y - size / 2, size, size);
}

function drawArrivalLight(g, route, lay, elapsed, duration) {
  const progress = elapsed / duration;
  const opacity = Math.min(1, progress * 8, (1 - progress) * 5);
  if (opacity <= 0) return;

  const { S, ox, oy } = lay;
  const length = route.gateOut - route.gateIn;
  const lead = route.gateIn + length * 1.24 * progress;
  const from = Math.max(route.gateIn, lead - length * 0.24);
  const to = Math.min(route.gateOut, lead);
  const start = sampleRoute(route, from);
  g.save();
  g.beginPath();
  g.moveTo(ox + start.x * S, oy + start.z * S);
  for (let d = from + 0.12; d < to; d += 0.12) {
    const point = sampleRoute(route, d);
    g.lineTo(ox + point.x * S, oy + point.z * S);
  }
  const tip = sampleRoute(route, to);
  g.lineTo(ox + tip.x * S, oy + tip.z * S);
  g.globalAlpha = opacity * 0.72;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#fff2a8';
  g.lineWidth = S * 0.075;
  g.shadowColor = '#ffd368';
  g.shadowBlur = S * 0.18;
  g.stroke();
  g.restore();
}

function drawFinger(g, x, y, scale, pressed) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.beginPath();
  g.arc(0, 0, pressed ? 36 : 44, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.fill();
  // the art's fingertip sits at 23 % / 3 % of the image
  const img = getSprites().hand;
  const w = 170;
  const h = (w * img.height) / img.width;
  g.drawImage(img, -w * 0.23, -h * 0.03, w, h);
  g.restore();
}

function drawScenery(g, img, x, y, width, vertical = false, shadows = true) {
  const height = width * img.height / img.width;
  g.save();
  g.translate(x, y);
  if (vertical) g.rotate(Math.PI / 2);
  g.shadowColor = '#163f3070';
  g.shadowBlur = shadows ? width * 0.045 : 0;
  g.shadowOffsetY = width * 0.025;
  g.drawImage(img, -width / 2, -height / 2, width, height);
  g.restore();
}

function draw(R, now) {
  const { g, W, H, level, lay } = R;
  const sp = getSprites();
  if (!g || !sp || !level || !lay) return;
  const effects = R.quality.effects && !R.reduceMotion;
  const { S, ox, oy } = lay;
  const { rows, cols } = level;
  g.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const px = (x) => ox + x * S;
  const py = (y) => oy + y * S;
  const won = R.phase === 'run' || R.phase === 'won';

  // In gate-local space, up points into the board and down points out.
  const gateOf = (li, which) => {
    const info = level.lanes[li][which];
    const [vx, vy] = SIDE_VEC[info.side];
    const dist = 0.5 + GATE_OUT;
    return {
      li,
      which,
      vx,
      vy,
      rockCell: gateIsOuter(level, info) ? null : (info.r + vy) * cols + info.c + vx,
      cx: px(info.c - cols / 2 + 0.5 + vx * dist),
      cy: py(info.r - rows / 2 + 0.5 + vy * dist),
      rot: (info.side - 2) * Math.PI / 2,
    };
  };
  const gates = level.lanes.flatMap((_, li) => [gateOf(li, 'entry'), gateOf(li, 'exit')]);
  const gateRocks = new Set(gates.map(gate => gate.rockCell));
  const multi = level.lanes.length > 1;
  // keep only the board side of a gate's plane (everything beyond the gate centre is hidden)
  const clipInside = (gt) => {
    const ang = Math.atan2(gt.vy, gt.vx);
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const B = 6000;
    const pt = (lx, ly) => [gt.cx + lx * c - ly * s, gt.cy + lx * s + ly * c];
    const [a, b, d, e] = [pt(-B, -B), pt(0, -B), pt(0, B), pt(-B, B)];
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.lineTo(d[0], d[1]);
    g.lineTo(e[0], e[1]);
    g.closePath();
    g.clip();
  };
  // --- board frame
  const bx = px(-cols / 2) - 0.17 * S;
  const by = py(-rows / 2) - 0.17 * S;
  const bw = cols * S + 0.34 * S;
  const bh = rows * S + 0.34 * S;
  if (R.consoleFinish) {
    g.beginPath();
    g.roundRect(px(-cols / 2 - 0.03), py(lay.topClue - TOP_READOUT_HEIGHT / 2 - 0.04), (cols + 0.06) * S, (TOP_READOUT_HEIGHT + 0.08) * S, 0.13 * S);
    g.roundRect(px(lay.rightClue - SIDE_READOUT_WIDTH / 2 - 0.04), py(-rows / 2 - 0.03), (SIDE_READOUT_WIDTH + 0.08) * S, (rows + 0.06) * S, 0.13 * S);
    g.fillStyle = '#0c4690';
    g.fill();
    g.lineWidth = Math.max(1, S * 0.037);
    g.strokeStyle = R.coach?.clues ? '#ffc06a' : R.consoleFinish.highlight;
    g.stroke();
  }
  g.save();
  g.shadowColor = 'rgba(10,70,90,0.38)';
  g.shadowBlur = effects ? S * 0.22 : 0;
  g.shadowOffsetY = S * 0.1;
  g.beginPath();
  g.roundRect(bx, by, bw, bh, S * 0.2);
  g.fillStyle = '#ffffff'; // white candy rim, like the map-stage buttons
  g.fill();
  g.restore();
  g.beginPath();
  g.roundRect(bx + S * 0.035, by + S * 0.035, bw - S * 0.07, bh - S * 0.07, S * 0.17);
  g.strokeStyle = '#bfe3ea';
  g.lineWidth = S * 0.05;
  g.stroke();

  // --- cells
  const inPath = new Set(R.paths.flat());
  const laneOf = new Map();
  R.paths.forEach((p, li) => p.forEach((c) => laneOf.set(c, li)));
  const givenSet = new Set(level.given);
  g.save();
  g.beginPath();
  g.roundRect(px(-cols / 2), py(-rows / 2), cols * S, rows * S, S * 0.08);
  g.clip();
  const ground = R.ground;
  if (ground) {
    const scale = Math.max(cols * S / ground.width, rows * S / ground.height);
    const width = ground.width * scale;
    const height = ground.height * scale;
    g.drawImage(ground, px(0) - width / 2, py(0) - height / 2, width, height);
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const x = px(c - cols / 2);
      const y = py(r - rows / 2);
      if (!ground) {
        g.drawImage((r + c) % 2 ? sp.grassA : sp.grassB, x, y, S + 0.6, S + 0.6);
      } else if ((r + c) % 2) {
        g.fillStyle = 'rgba(24,46,43,0.12)';
        g.fillRect(x, y, S, S);
      }
      if (multi && inPath.has(i)) {
        g.globalAlpha = 0.3;
        g.fillStyle = LANE_PAINT[laneOf.get(i) % LANE_PAINT.length].body;
        g.fillRect(x, y, S + 0.6, S + 0.6);
        g.globalAlpha = 1;
      }
      if (inPath.has(i) && won) {
        g.fillStyle = 'rgba(120,230,130,0.35)';
        g.fillRect(x, y, S + 0.6, S + 0.6);
      }
      if (givenSet.has(i)) {
        g.fillStyle = 'rgba(255,226,90,0.3)';
        g.fillRect(x, y, S + 0.6, S + 0.6);
      }
    }
  }
  // The rock occupies the blocked neighbor; the gate sign is drawn above it.
  for (const bi of level.blocks) {
    const x = px((bi % cols) - cols / 2 + 0.5);
    const y = py(Math.floor(bi / cols) - rows / 2 + 0.5);
    if (R.consoleFinish && gateRocks.has(bi)) {
      drawScenery(g, sp.gateRock, x, y, S * 1.07, false, effects);
    } else {
      g.fillStyle = 'rgba(40,110,50,0.55)';
      g.fillRect(x - S / 2, y - S / 2, S + 0.6, S + 0.6);
      drawScenery(g, sp.boardCanopy, x, y, S * 0.74, false, effects);
    }
  }
  // soft grid lines
  g.strokeStyle = R.consoleFinish ? 'rgba(255,255,255,0.48)' : 'rgba(30,90,30,0.14)';
  g.lineWidth = 1;
  g.beginPath();
  for (let r = 1; r < rows; r++) {
    g.moveTo(px(-cols / 2), py(r - rows / 2));
    g.lineTo(px(cols / 2), py(r - rows / 2));
  }
  for (let c = 1; c < cols; c++) {
    g.moveTo(px(c - cols / 2), py(-rows / 2));
    g.lineTo(px(c - cols / 2), py(rows / 2));
  }
  g.stroke();
  g.restore();

  // Walls occupy only the boundary: both neighbouring cells stay playable.
  for (const [a, b] of level.walls) {
    const ar = Math.floor(a / cols), ac = a % cols;
    const br = Math.floor(b / cols), bc = b % cols;
    const x = px((ac + bc) / 2 - cols / 2 + 0.5);
    const y = py((ar + br) / 2 - rows / 2 + 0.5);
    drawScenery(g, sp.boardWall, x, y, S * 0.98, ar === br, effects);
  }
  const rails = getRailSet(R.railSkin);
  const fixedCells = new Set(level.fixed.map(({ cell }) => cell));
  for (const f of level.fixed) {
    const x=px(f.cell%cols-cols/2+0.5), y=py(Math.floor(f.cell/cols)-rows/2+0.5);
    const {kind,k}=pieceTurns(...f.sides);
    drawTile(g,kind==='curve'?rails.curve:rails.straight,x,y,S+0.5,k,1);
    g.fillStyle='#22546d'; g.beginPath(); g.arc(x+S*0.28,y-S*0.28,S*0.1,0,Math.PI*2); g.fill();
    g.fillStyle='#fff'; g.font=boardFont(S*0.14); g.textAlign='center'; g.fillText('•',x+S*0.28,y-S*0.24);
  }
  for (const [key,value] of Object.entries(R.notes || {})) {
    const cell=+key; if(inPath.has(cell)) continue;
    const size=S*0.5;
    g.drawImage(value===1?sp.noteDot:sp.noteCross,px(cell%cols-cols/2+0.5)-size/2,py(Math.floor(cell/cols)-rows/2+0.5)-size/2,size,size);
  }
  // --- gold star markers on the ground
  for (const gi of level.given) {
    const x = px((gi % cols) - cols / 2 + 0.5);
    const y = py(Math.floor(gi / cols) - rows / 2 + 0.5);
    const s = S * 0.64;
    g.globalAlpha = inPath.has(gi) ? 0.55 : 1;
    g.drawImage(sp.tileStar, x - s / 2, y - s / 2, s, s);
    g.globalAlpha = 1;
  }

  // --- rails
  const seen = new Set();
  R.paths.forEach((path, li) => {
    const conns = pathConnections(level, path, li);
    path.forEach((cell, i) => {
      seen.add(cell);
      if (!R.appear.has(cell)) R.appear.set(cell, now);
      const age = effects ? Math.min(1, (now - R.appear.get(cell)) / RAIL_SNAP_MS) : 1;
      const cx = px((cell % cols) - cols / 2 + 0.5);
      const cy = py(Math.floor(cell / cols) - rows / 2 + 0.5);
      if (effects) drawMotion(g, sp.motion, 0, age, cx, cy, S * 1.14);
      // The fixed piece already shows both connections, even when it is the open end of a path.
      if (fixedCells.has(cell)) return;
      const bounce = 1 - 0.38 * (1 - age) ** 3 + 0.14 * Math.sin(Math.PI * age) * (1 - age);
      const { kind, k } = pieceTurns(...conns[i]);
      const img = kind === 'curve' ? rails.curve : kind === 'half' ? rails.half : rails.straight;
      drawTile(g, img, cx, cy, S + 0.5, k, bounce);
    });
  });
  for (const key of [...R.appear.keys()]) if (!seen.has(key)) R.appear.delete(key);

  // --- power-up "peek": lay out translucent copies of the suggested rail pieces.
  if (R.peekPieces) {
    const { reveal, opacity } = peekMotion(R.peekUntil - now, R.peekPieces.length - 1, !effects);
    const preview = getPeekRailSet();
    g.save();
    g.shadowColor = '#ffe088aa';
    g.shadowBlur = effects ? S * 0.14 : 0;
    R.peekPieces.forEach(({ cell, kind, k }, i) => {
      g.globalAlpha = 0.68 * opacity * peekPieceOpacity(reveal, i, R.peekPieces.length);
      drawTile(g, preview[kind], px(cell % cols - cols / 2 + 0.5), py(Math.floor(cell / cols) - rows / 2 + 0.5), S + 0.5, k);
    });
    g.restore();
  }

  // --- numbers
  const drawClue = (n, state, wx, wy, signalAt, column) => {
    const x = px(wx);
    const y = py(wy);
    const age = signalAt == null || !effects ? 1 : Math.min(1, (now - signalAt) / CLUE_PULSE_MS);
    if (R.consoleFinish) {
      const length = S * 0.97;
      const depth = S * (column ? TOP_READOUT_HEIGHT : SIDE_READOUT_WIDTH);
      const art = sp.clueFaceTrim;
      const pointer = sp.clueTabTrim;
      g.save();
      g.translate(x, y);
      if (!column) g.rotate(Math.PI / 2);
      if (age < 1) g.filter = `brightness(${1 + Math.sin(Math.PI * age) * 0.16})`;
      g.drawImage(sp.clueFaces[state], art.x, art.y, art.w, art.h, -length / 2, -depth / 2, length, depth);
      g.filter = 'none';
      // The reference has a short beveled chevron attached to the enamel, even above a gate.
      const tipWidth = S * 0.35;
      const tipHeight = S * 0.225;
      g.drawImage(sp.clueTab, pointer.x, pointer.y, pointer.w, pointer.h, -tipWidth / 2, depth / 2 - S * 0.045, tipWidth, tipHeight);
      g.restore();

      g.font = boardFont(S * 0.36);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = CLUE_INK;
      g.fillText(formatNumber(n), x, y + S * 0.02);
      return;
    }
    const st = CLUE[state];
    const rad = S * 0.3 * (1 + 0.17 * Math.sin(age * Math.PI) * (1 - age));
    const img = sp[st.btn];
    const w = rad * 2 * 1.36; // the sprite includes its white rim and base plate
    const h = w * (370 / 380);
    if (effects) drawMotion(g, sp.motion, 1, age, x, y, S * 1.13);
    g.drawImage(img, x - w / 2, y - h * 0.46, w, h);
    g.font = boardFont(S * 0.4);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = S * 0.085;
    g.strokeStyle = st.stroke;
    const label = formatNumber(n);
    if (state !== 'normal') g.strokeText(label, x, y + S * 0.02);
    g.fillStyle = st.fg;
    g.fillText(label, x, y + S * 0.02);
    if (R.coach?.clues) {
      const k = 1 + 0.14 * Math.sin(now / 200);
      g.beginPath();
      g.arc(x, y, rad * 1.3 * k, 0, Math.PI * 2);
      g.lineWidth = S * 0.06;
      g.strokeStyle = '#ff9f1a';
      g.stroke();
    }
  };
  level.colClues.forEach((n, c) =>
    drawClue(n, lineState(R.counts.cols[c], n), c - cols / 2 + 0.5, lay.topClue, R.cluePulses.cols[c], true),
  );
  level.rowClues.forEach((n, r) =>
    drawClue(n, lineState(R.counts.rows[r], n), lay.rightClue, r - rows / 2 + 0.5, R.cluePulses.rows[r], false),
  );
  if (R.coach?.star) {
    for (const gi of level.given) {
      const k = 1 + 0.14 * Math.sin(now / 200);
      g.beginPath();
      g.arc(px((gi % cols) - cols / 2 + 0.5), py(Math.floor(gi / cols) - rows / 2 + 0.5), S * 0.5 * k, 0, Math.PI * 2);
      g.lineWidth = S * 0.07;
      g.strokeStyle = '#ff9f1a';
      g.stroke();
    }
  }

  const drawCar = (img, t, x, y, angle, sway = 0) => {
    const k = (CAR_LEN * S) / t.w;
    g.save();
    g.translate(x, y);
    g.rotate(angle + sway);
    g.scale(1 + sway * 0.65, 1 - sway * 0.65);
    g.shadowColor = 'rgba(30,20,10,0.3)';
    g.shadowBlur = effects ? S * 0.1 : 0;
    g.shadowOffsetY = S * 0.04;
    g.drawImage(img, -(t.x + t.w / 2) * k, -(t.y + t.h / 2) * k, img.width * k, img.height * k);
    g.restore();
  };

  if (R.stationMotion && R.phase === 'play') {
    const { engine } = getTrainSet(R.skin);
    const intro = R.intro;
    if (intro) intro.start ??= now;
    for (let li = 0; li < level.lanes.length; li++) {
      const { cx, cy, vx, vy } = gates[li * 2];
      const elapsed = intro ? now - intro.start - li * INTRO_STAGGER_MS : Infinity;
      const motion = effects && intro && !intro.short;
      const settle = Math.min(1, Math.max(0, elapsed / 350));
      const offset = PARKED - (motion ? 0.22 * (1 - settle) ** 3 : 0);
      const x = cx - vx * S * offset;
      const y = cy - vy * S * offset;
      const angle = Math.atan2(-vy, -vx);
      drawCar(engine, sp.engineTrim, x, y, angle);
      const puffAt = motion ? 145 : 0;
      if (intro && !intro.puffed[li] && elapsed >= puffAt) {
        intro.puffed[li] = true;
        if (effects) R.puffs.push({ x: (x - ox) / S - vx * 0.2, y: (y - oy) / S - vy * 0.2, angle, born: now, size: 0.74 });
        if (li === 0) sfx.ready();
      }
    }
    if (intro && now - intro.start >= 350 + (level.lanes.length - 1) * INTRO_STAGGER_MS) R.intro = null;
  }

  // --- trains: clip each car as it crosses a gate, since a route can curve behind an interior gate
  if (R.phase === 'run' && R.routes && !R.done) {
    const set = getTrainSet(R.skin);
    const seconds = Math.max(0, (now - R.runStart) / 1000);
    let allGone = true;
    if (R.stationMotion && effects) {
      R.routes.forEach((rt) => drawArrivalLight(g, rt, lay, seconds, rt.runSeconds));
    }
    R.routes.forEach((rt, li) => {
      const { start, distance, speed } = rt;
      const traveled = R.runLinear ? seconds * speed : trainTravel(seconds, distance, speed, R.stationMotion ? RUN_RAMP : undefined);
      if (traveled >= distance) return;
      const d = start + traveled;
      allGone = false;
      if (effects && now - (R.lastPuff[li] ?? -Infinity) > (R.quality.name === 'balanced' ? 240 : 120) && d > rt.gateIn && d < rt.gateOut) {
        const head = sampleRoute(rt, d);
        R.lastPuff[li] = now;
        R.puffs.push({ x: head.x + Math.cos(head.ang) * 0.2, y: head.z + Math.sin(head.ang) * 0.2, angle: head.ang, born: now, size: 0.86 });
      }
      if (effects && !R.arrivals[li] && d >= rt.gateOut) {
        R.arrivals[li] = true;
        const exit = gates[li * 2 + 1];
        R.puffs.push({ x: (exit.cx - ox) / S, y: (exit.cy - oy) / S, angle: Math.atan2(exit.vy, exit.vx), born: now, size: 1.14 });
      }
      for (let i = 3; i >= 0; i--) {
        const dd = d - i * CAR_GAP;
        if (dd < rt.gateIn - CAR_LEN * 0.5 || dd > rt.gateOut + CAR_LEN * 0.5) continue;
        const s = sampleRoute(rt, dd);
        const img = i === 0 ? set.engine : set.wagons[i - 1];
        const t = i === 0 ? sp.engineTrim : sp.wagonTrim;
        g.save();
        if (dd < rt.gateIn + CAR_LEN) clipInside(gates[li * 2]);
        if (dd > rt.gateOut - CAR_LEN) clipInside(gates[li * 2 + 1]);
        const sway = effects ? Math.sin(seconds * 22 - i * 0.9) * (i === 0 ? 0.022 : 0.036) : 0;
        drawCar(img, t, px(s.x), py(s.z), s.ang, sway);
        g.restore();
      }
    });
    if (allGone) {
      R.done = true;
      R.stopTrain?.();
      R.stopTrain = null;
      R.onRunDone?.();
    }
  }
  R.puffs = R.puffs.filter((p) => now - p.born < PUFF_MS);
  for (const p of R.puffs) {
    const age = (now - p.born) / PUFF_MS;
    // The smoke strip drifts toward its top edge; rotate that drift behind the engine.
    g.save();
    g.translate(px(p.x), py(p.y));
    g.rotate(p.angle - Math.PI / 2);
    if (sp.motion) drawMotion(g, sp.motion, 2, age, 0, 0, p.size * S);
    else {
      const size = S * p.size * (0.22 + 0.4 * age);
      g.globalAlpha = 0.9 * (1 - age);
      g.drawImage(sp.smoke, -size / 2, -size / 2 - S * age * 0.28, size, size);
    }
    g.restore();
  }

  // --- gates on top: the train comes out of / goes into them
  for (const gate of gates) drawGateArt(g, gate, S, formatNumber(gate.li + 1), boardFont(S * 0.22));

  // --- coach finger (always on top)
  const gh = R.coach?.ghost;
  if (gh && gh.cells.length) {
    const pts = gh.cells.map((cell) => [(cell % cols) - cols / 2 + 0.5, Math.floor(cell / cols) - rows / 2 + 0.5]);
    const speed = gh.kind === 'next' ? 1.1 : 1.6;
    const hold = 0.55;
    const total = Math.max(1, pts.length - 1) / speed;
    const cycle = total + hold * 2;
    const tt = gh.startedAt == null
      ? (now / 1000) % cycle
      : hold + Math.max(0, Math.min(1, (now - gh.startedAt) / gh.duration)) * total;
    let p = 0;
    if (tt > hold) p = Math.min(1, (tt - hold) / total) * (pts.length - 1);
    const i = Math.max(0, Math.min(pts.length - 2, Math.floor(p)));
    const f = pts.length > 1 ? p - i : 0;
    const a = pts[i];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const e = f * f * (3 - 2 * f);
    const pressed = tt > hold * 0.4 && tt < cycle - hold * 0.4;
    drawFinger(g, px(a[0] + (b[0] - a[0]) * e), py(a[1] + (b[1] - a[1]) * e), ((pressed ? 0.92 : 1.12) * 1.25 * S) / 256, pressed);
  }
}

export default function BoardCanvas({ level, paths, pathRef, peekUntil = 0, peekTrail = null, notes = {}, noteMode = false, onNote, evalResult, phase, coach, skin, railSkin, ground, consoleFinish, reserveBottom = 0, onPath, onRunDone, interactive = true, stationMotion = false, introAttempt = null, shortIntro = false }) {
  const wrapRef = useRef(null);
  const cvRef = useRef(null);
  const R = useRef({
    appear: new Map(),
    puffs: [],
    cluePulses: { rows: [], cols: [] },
    dirty: true,
    ready: false,
    paths: [],
    counts: { rows: [], cols: [] },
    phase: 'play',
  });
  const cbRef = useRef({});
  cbRef.current = { onNote, noteMode, onPath, onRunDone, pathRef, level, reserveBottom, consoleFinish };

  // keep the draw state in sync with props
  useEffect(() => {
    const r = R.current;
    const levelChanged = r.level !== level;
    if (r.W && (levelChanged || r.reserveBottom !== reserveBottom || r.consoleFinish !== consoleFinish)) {
      r.lay = layoutFor(level, r.W, r.H, reserveBottom, consoleFinish);
    }
    r.reserveBottom = reserveBottom;
    r.consoleFinish = consoleFinish;
    r.level = level;
    r.paths = paths;
    r.notes = notes;
    r.peekUntil = peekUntil;
    if (levelChanged || r.peekTrail !== peekTrail) {
      r.peekTrail = peekTrail;
      const cells = peekTrail?.cells;
      r.peekPieces = cells?.length > 1 ? cells.map((cell, i) => {
        const from = dirBetween(level, cell, cells[i === 0 ? 1 : i - 1]);
        const to = i > 0 && i < cells.length - 1 ? dirBetween(level, cell, cells[i + 1]) : -1;
        return { cell, ...pieceTurns(from, to) };
      }) : null;
    }
    if (levelChanged) {
      r.appear = new Map(paths.flat().map((cell) => [cell, -Infinity]));
      r.cluePulses = { rows: [], cols: [] };
    } else {
      const now = performance.now();
      for (const axis of ['rows', 'cols']) {
        const clues = axis === 'rows' ? level.rowClues : level.colClues;
        evalResult.counts[axis].forEach((count, i) => {
          if (count !== clues[i]) delete r.cluePulses[axis][i];
          else if (r.counts[axis][i] !== count) r.cluePulses[axis][i] = now;
        });
      }
    }
    r.counts = evalResult.counts;
    r.coach = coach;
    r.skin = skin;
    r.railSkin = railSkin;
    r.ground = ground;
    r.onRunDone = () => cbRef.current.onRunDone?.();
    r.stationMotion = stationMotion;
    if (phase === 'play' && introAttempt !== null && r.introAttempt !== introAttempt) {
      r.introAttempt = introAttempt;
      r.intro = { short: shortIntro, puffed: [] };
    }
    if (phase === 'run' && r.phase !== 'run') {
      r.routes = paths.map((pp, li) => buildRoute(level, level.lanes[li], pathConnections(level, pp, li), pp, GATE_OUT));
      for (const route of r.routes) {
        route.start = route.gateIn + (stationMotion ? PARKED : -0.45);
        route.distance = route.gateOut + 3 * CAR_GAP + CAR_LEN * 0.5 - route.start;
      }
      const longest = Math.max(...r.routes.map(({ distance }) => distance));
      for (const route of r.routes) {
        route.runSeconds = RUN_SECONDS * (0.88 + 0.12 * route.distance / longest);
        route.speed = stationMotion ? route.distance / (route.runSeconds - RUN_RAMP) : RUN_SPEED;
      }
      r.runStart = performance.now();
      r.runLinear = r.reduceMotion;
      r.intro = null;
      r.done = false;
      r.puffs = [];
      r.lastPuff = [];
      r.arrivals = [];
    }
    if (phase === 'play') {
      r.routes = null;
      r.done = false;
    }
    r.phase = phase;
    r.invalidate?.();
  }, [level, paths, evalResult, phase, coach, skin, railSkin, ground, consoleFinish, reserveBottom, peekUntil, peekTrail, notes, stationMotion, introAttempt, shortIntro]);

  useEffect(() => {
    if (phase !== 'run') return;
    const r = R.current;
    r.stopTrain = sfx.train();
    return () => {
      r.stopTrain?.();
      r.stopTrain = null;
    };
  }, [phase]);

  // size + render loop
  useEffect(() => {
    const cv = cvRef.current;
    const wrap = wrapRef.current;
    const r = R.current;
    r.g = cv.getContext('2d');
    r.quality = getVisualQuality();
    if (import.meta.env.DEV) window.__board = r; // dev/test hook
    const app = wrap.closest('.app');
    let active = true;
    let raf = 0;
    let nextDraw = 0;
    let lastDraw = 0;
    let pressure = 0;
    const visible = () => !document.hidden && !app?.classList.contains('popup-open');
    const schedule = () => {
      if (active && !raf && visible()) raf = requestAnimationFrame(loop);
    };
    const invalidate = () => {
      r.dirty = true;
      schedule();
    };
    r.invalidate = invalidate;
    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, r.quality.pixelRatio);
      r.W = Math.max(1, rect.width);
      r.H = Math.max(1, rect.height);
      r.dpr = dpr;
      const width = Math.round(r.W * dpr);
      const height = Math.round(r.H * dpr);
      if (cv.width !== width) cv.width = width;
      if (cv.height !== height) cv.height = height;
      const lv = cbRef.current.level;
      r.lay = layoutFor(lv, r.W, r.H, cbRef.current.reserveBottom, cbRef.current.consoleFinish);
      invalidate();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => {
      r.reduceMotion = motion.matches;
      if (r.reduceMotion) r.puffs = [];
      invalidate();
    };
    syncMotion();
    motion.addEventListener('change', syncMotion);
    r.ready = true;
    const animating = (t) =>
      r.coach || r.peekPieces || (r.phase === 'play' && r.intro) || (r.phase === 'run' && !r.done)
      || r.puffs.length > 0 || (r.quality.effects && !r.reduceMotion &&
        ([...r.appear.values()].some(t0 => t - t0 < RAIL_SNAP_MS) ||
          r.cluePulses.rows.some(t0 => t - t0 < CLUE_PULSE_MS) ||
          r.cluePulses.cols.some(t0 => t - t0 < CLUE_PULSE_MS)));
    function loop(t) {
      raf = 0;
      if (!visible()) return;
      const interval = 1000 / r.quality.fps;
      if (t + 1 < nextDraw) { schedule(); return; }
      if (r.peekPieces && t >= r.peekUntil) {
        r.peekPieces = null;
        r.dirty = true;
      }
      r.dirty = false;
      const started = performance.now();
      draw(r, t);
      const moving = animating(t);
      const slow = performance.now() - started > interval * .72
        || (moving && lastDraw && t - lastDraw > interval * 1.65 && t - lastDraw < 180);
      if (r.quality.effects && (pressure = Math.max(0, pressure + (slow ? 1 : -1))) >= 8) {
        r.quality = reduceVisualQuality(r.quality);
        pressure = 0;
        if (!r.quality.effects) r.puffs = [];
        resize();
      }
      nextDraw = t - nextDraw >= interval ? t + interval : nextDraw + interval;
      if (moving || r.dirty) {
        lastDraw = t;
        schedule();
      } else {
        lastDraw = 0;
        nextDraw = 0;
        pressure = 0;
      }
    }
    const popupWatcher = app ? new MutationObserver(invalidate) : null;
    popupWatcher?.observe(app, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', invalidate);
    document.fonts?.ready.then(invalidate);
    return () => {
      active = false;
      r.invalidate = null;
      cancelAnimationFrame(raf);
      ro.disconnect();
      popupWatcher?.disconnect();
      document.removeEventListener('visibilitychange', invalidate);
      motion.removeEventListener('change', syncMotion);
    };
  }, []);

  // --- touch / mouse input
  const drag = useRef(null);
  const world = (e) => {
    const rect = cvRef.current.getBoundingClientRect();
    const { lay } = R.current;
    return [(e.clientX - rect.left - lay.ox) / lay.S, (e.clientY - rect.top - lay.oy) / lay.S];
  };
  const cellAt = (x, y) => {
    const lv = cbRef.current.level;
    const c = Math.floor(x + lv.cols / 2);
    const r = Math.floor(y + lv.rows / 2);
    return r < 0 || c < 0 || r >= lv.rows || c >= lv.cols ? -1 : r * lv.cols + c;
  };
  const sample = (x, y) => {
    const cell = cellAt(x, y);
    if (cell === -1 || drag.current?.lane == null) return;
    const { level: lv, pathRef: pr, onPath: op } = cbRef.current;
    const next = stepOnto(lv, pr.current, drag.current.lane, cell);
    if (next !== pr.current) {
      op(next);
    }
  };
  const enabled = interactive && phase === 'play';
  const onDown = (e) => {
    if (!enabled) return;
    const [x, y] = world(e);
    const cell = cellAt(x, y);
    if (cell === -1) return;
    if (cbRef.current.noteMode) { cbRef.current.onNote?.(cell); return; }
    const { level: lv, pathRef: pr } = cbRef.current;
    const lane = laneForCell(lv, pr.current, cell);
    if (lane === -1) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x, y, lane };
    sample(x, y);
  };
  const onMove = (e) => {
    if (!drag.current || !enabled) return;
    const [x, y] = world(e);
    const n = Math.max(1, Math.ceil(Math.hypot(x - drag.current.x, y - drag.current.y) / 0.2));
    for (let i = 1; i <= n; i++) sample(drag.current.x + ((x - drag.current.x) * i) / n, drag.current.y + ((y - drag.current.y) * i) / n);
    drag.current = { ...drag.current, x, y };
  };
  const onUp = () => (drag.current = null);

  return (
    <div ref={wrapRef} className="board-canvas">
      <canvas
        ref={cvRef}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        style={{ touchAction: 'none', width: '100%', height: '100%', display: 'block' }}
      />
    </div>
  );
}
