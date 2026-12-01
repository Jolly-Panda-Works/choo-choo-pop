import { PEEK_MS } from '../config.js';
import { sampleRoute } from './route.js';

const clamp = (n) => Math.min(1, Math.max(0, n));
const smooth = (n) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};

export function peekMotion(remaining, distance, reducedMotion) {
  const elapsed = PEEK_MS - remaining;
  const reveal = reducedMotion ? 1 : smooth(elapsed / (460 + 125 * distance));
  const opacity = smooth(elapsed / (reducedMotion ? 160 : 420)) * smooth(remaining / 780);
  return { reveal, opacity };
}

export function drawPeek(g, route, { S, ox, oy }, remaining, reducedMotion) {
  const { reveal, opacity } = peekMotion(remaining, route.total, reducedMotion);
  if (!opacity || !reveal) return;
  const visible = reveal * route.total;
  const tip = sampleRoute(route, visible);
  const x = ox + tip.x * S;
  const y = oy + tip.z * S;

  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(ox + route.pts[0][0] * S, oy + route.pts[0][1] * S);
  for (let i = 1; i < route.pts.length && route.dist[i] < visible; i++) {
    const [px, pz] = route.pts[i];
    g.lineTo(ox + px * S, oy + pz * S);
  }
  g.lineTo(x, y);

  g.globalAlpha = opacity * 0.72;
  g.strokeStyle = '#17546a';
  g.lineWidth = S * 0.21;
  g.stroke();

  g.globalAlpha = opacity;
  g.strokeStyle = '#53e7da';
  g.shadowColor = '#8ff9ed';
  g.shadowBlur = S * 0.17;
  g.lineWidth = S * 0.13;
  g.stroke();

  g.shadowBlur = 0;
  g.strokeStyle = '#faffeb';
  g.lineWidth = S * 0.044;
  g.setLineDash([S * 0.07, S * 0.1]);
  g.stroke();

  if (reveal < 1) {
    g.globalAlpha = opacity * smooth((1 - reveal) * 5);
    g.fillStyle = '#fffbe2';
    g.shadowColor = '#77f9ee';
    g.shadowBlur = S * 0.24;
    g.beginPath();
    g.arc(x, y, S * 0.083, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
