import { ART, UI_ART, V5_ART } from '../board/sprites.js';

// Shared gradients for the glossy icons (rendered once by <IconDefs /> in App.jsx).
export function IconDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <radialGradient id="g-coin" cx="35%" cy="28%" r="80%">
          <stop offset="0" stopColor="#fff6a8" />
          <stop offset="0.45" stopColor="#ffd93b" />
          <stop offset="1" stopColor="#f0a30a" />
        </radialGradient>
      </defs>
    </svg>
  );
}

/** White icon (art/icons), as tall as the text around it. */
export const Icon = ({ name }) => <img className="gi" src={`${ART}icons/${name}.webp`} alt="" draggable="false" />;

export function MapIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6zm6-3v15m6-12v15" />
    </svg>
  );
}

export function Coin({ size = 22 }) {
  return <img className="coin-ico" src={`${V5_ART}coin-gold.webp`} width={size} height={size} alt="" draggable="false" />;
}

/** Coin counter chip (coin + green plus + amount) - the same on every screen; it opens the coin popup. */
export function CoinChip({ amount, onClick, label, className = '' }) {
  return (
    <button className={'chip coin-chip ' + className} onClick={onClick} aria-label={label}>
      <span className="coin-mark">
        <Coin size={44} />
        <img className="coin-plus" src={`${V5_ART}circle-green.webp`} alt="" draggable="false" />
        <img className="coin-plus cross" src={`${V5_ART}plus-white.webp`} alt="" draggable="false" />
      </span>
      <span className="coin-amount" aria-live="polite">{amount}</span>
    </button>
  );
}

// `size` is a number of px, or a CSS size string like '60%' (inside the scaled v5 popups)
const dim = (size) => (typeof size === 'string' ? { style: { width: size, height: 'auto' } } : { width: size, height: size });
const fit = (size) => ({ ...dim(size), style: { ...dim(size).style, objectFit: 'contain' } });
export function Bulb({ size = 26 }) {
  return <img src={`${V5_ART}icon-hint.webp`} {...fit(size)} alt="" draggable="false" />;
}

/**
 * Glossy map-stage stars. `pop` reveals the earned stars one at a time.
 */
export function Stars({ n, size = 16, className = '', pop = false, earnedOnly = false }) {
  return (
    <span className={'stars ' + className}>
      {(earnedOnly ? [1, 2, 3].slice(0, n) : [1, 2, 3]).map((i) => {
        const on = i <= n;
        return (
          <img
            key={i}
            src={`${ART}map/ui/star-${on ? 'gold' : 'grey'}.webp`}
            width={size}
            height={Math.round(size * 0.95)}
            alt=""
            draggable="false"
            className={pop && on ? 'earned-star' : ''}
            style={pop && on ? { animationDelay: `${earnedOnly ? 105 + (i - 1) * 115 : 180 + i * 125}ms` } : undefined}
          />
        );
      })}
    </span>
  );
}

export const BackIcon = () => (
  <svg viewBox="0 0 24 24" width="26" height="26">
    <path d="M15 5l-7 7 7 7" />
  </svg>
);

/** Round orange "back" button of the v4 UI kit (white curved arrow drawn on top of the glossy bubble). */
export function BackButton({ onClick, label, className = '' }) {
  return (
    <button className={'back-btn ' + className} onClick={onClick} aria-label={label}>
      <img src={`${V5_ART}back-btn.webp`} alt="" draggable="false" />
      <img className="back-arrow" src={`${V5_ART}back-arrow.webp`} alt="" draggable="false" />
    </button>
  );
}

/** Power-up icons: star tile, eraser, eye (peek). */
export function PowerIcon({ id, size = 40 }) {
  if (id === 'freeze') return <img src={ART + 'ui/icon-freeze-v1.png'} {...fit(size)} alt="" draggable="false" />;
  const src = id === 'star' ? 'map/ui/star-gold.webp' : `v5/icon-${id}.webp`;
  return <img src={ART + src} {...fit(size)} alt="" draggable="false" />;
}
