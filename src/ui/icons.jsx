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
    <svg className="gi" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path fillRule="evenodd" d="M1 6.4a1.4 1.4 0 0 1 .8-1.26l5.5-2.7a2 2 0 0 1 1.76 0l6.58 3.2 5.34-2.6A1.4 1.4 0 0 1 23 4.3v13.3a1.4 1.4 0 0 1-.8 1.26l-5.5 2.7a2 2 0 0 1-1.76 0l-6.58-3.2-5.34 2.6A1.4 1.4 0 0 1 1 19.7zm7.18-.6a.85.85 0 0 1 .85.85v8.24a.85.85 0 0 1-1.7 0V6.65a.85.85 0 0 1 .85-.85zm7.64 3.31a.85.85 0 0 1 .85.85v7.39a.85.85 0 0 1-1.7 0V9.96a.85.85 0 0 1 .85-.85z" />
    </svg>
  );
}

export function HomeIcon() {
  return (
    <svg className="gi" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M1.5 10.1 11 2.3a1.6 1.6 0 0 1 2 0l9.5 7.8a1.5 1.5 0 0 1-.95 2.65H20v7.5A1.75 1.75 0 0 1 18.25 22H14v-5.5a2 2 0 0 0-4 0V22H5.75A1.75 1.75 0 0 1 4 20.25v-7.5H2.45a1.5 1.5 0 0 1-.95-2.65Z" />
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

export function Stars({ n, size = 16, className = '' }) {
  return (
    <span className={'stars ' + className}>
      {[1, 2, 3].map(i => (
        <img key={i} src={`${ART}map/ui/star-${i <= n ? 'gold' : 'grey'}.webp`} width={size} height={Math.round(size * 0.95)} alt="" draggable="false" />
      ))}
    </span>
  );
}

export function ResultStars({ n, label }) {
  const starArt = `${ART}map/ui/star-`;
  return (
    <span className="stars big win-stars" role="img" aria-label={label}>
      {[1, 2, 3].map(i => (
        <span className="win-star" key={i}>
          <img className="win-star-off" src={starArt + 'grey.webp'} width="58" height="55" alt="" draggable="false" />
          {i <= n && (
            <img className="earned-star" src={starArt + 'gold.webp'} width="58" height="55" alt="" draggable="false" style={{ animationDelay: `${240 + (i - 1) * 205}ms` }} />
          )}
        </span>
      ))}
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
