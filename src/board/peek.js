import { PEEK_MS } from '../config.js';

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

export function peekPieceOpacity(reveal, index, count) {
  const stagger = 0.65;
  return smooth(reveal * (1 + (count - 1) * stagger) - index * stagger);
}
