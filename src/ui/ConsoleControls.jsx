import { useEffect, useRef, useState } from 'react';
import { ART } from '../board/sprites.js';
import { timerFill, timerPandaFace } from '../game/timing.js';
import { useT } from '../i18n.js';

export const CONSOLE_ART = ART + 'console/';
const PANDA_EXPRESSIONS = ['happy', 'watchful', 'watchful', 'worried', 'worried', 'frozen'];

export function ConsoleButton({ part, className = '', children, onClick, locked = false, lessonPreview = false, disabled, ...props }) {
  const [clicked, setClicked] = useState(false);
  const release = useRef();
  const cap = part === 'exit' ? 'exit' : part === 'freeze' || part === 'peek' ? 'booster' : 'command';
  const showLockedArt = locked && !lessonPreview;
  useEffect(() => () => clearTimeout(release.current), []);

  return (
    <button
      {...props}
      type="button"
      className={`console-button ${className}${locked ? ' console-locked' : clicked ? ' console-clicked' : ''}`}
      disabled={locked || disabled}
      onClick={event => {
        setClicked(true);
        clearTimeout(release.current);
        release.current = setTimeout(() => setClicked(false), 165);
        onClick?.(event);
      }}
    >
      <img className="console-button-art console-raised" src={CONSOLE_ART + cap + (showLockedArt ? '-locked.png' : '-up.png')} alt="" draggable="false" />
      {!showLockedArt && <>
        <img className="console-button-art console-pressed" src={CONSOLE_ART + cap + '-down.png'} alt="" draggable="false" />
        <span className="console-button-content">{children}</span>
      </>}
    </button>
  );
}

export function ConsolePanda({ elapsedMs, targets, frozen, railReaction, solved }) {
  const face = timerPandaFace(elapsedMs, targets, frozen);
  const mistake = !solved && railReaction?.mistake;
  const cheers = solved || (railReaction && !mistake && !frozen);
  const expression = cheers ? 0 : mistake && !frozen ? 3 : face;
  return (
    <div className="console-panda" aria-hidden="true">
      <img
        key={solved ? 'solved' : railReaction?.id ?? 'resting'}
        className={cheers ? 'console-panda-reacts' : mistake ? 'console-panda-mistake' : undefined}
        src={CONSOLE_ART + `panda-${PANDA_EXPRESSIONS[expression]}.png`}
        alt=""
        draggable="false"
      />
    </div>
  );
}

export function ConsoleClock({ elapsedMs, targets, frozen = false, locked = false }) {
  const t = useT();
  if (locked) {
    return (
      <div className="console-clock" data-lesson-target="timer">
        <img src={CONSOLE_ART + 'dial-locked.png'} alt={t('timerLocked')} draggable="false" />
      </div>
    );
  }

  const remaining = timerFill(elapsedMs, targets);
  const start = 225;
  const sweep = 270;
  const marks = Array.from({ length: 10 }, (_, index) => start + index * 30);

  return (
    <div
      className={`console-clock${frozen ? ' console-clock-frozen' : ''}`}
      data-lesson-target="timer"
      role="progressbar"
      aria-label={t('timeStars')}
      aria-valuenow={Math.round(remaining * 100)}
      aria-valuetext={frozen ? t('pw_freeze') : undefined}
    >
      <img className="clock-face clock-face-normal" src={CONSOLE_ART + 'dial.png'} alt="" draggable="false" />
      <img className="clock-face clock-face-ice" src={CONSOLE_ART + 'dial-frozen.png'} alt="" draggable="false" />
      <div className="clock-instrument" aria-hidden="true">
        <svg className="clock-scale" viewBox="0 0 100 100">
          <g transform="rotate(135 50 50)" fill="none" strokeWidth="5">
            <circle className="clock-cool-zone" cx="50" cy="50" r="34" pathLength="100" strokeDasharray="61 39" />
            <circle cx="50" cy="50" r="34" pathLength="100" stroke="#dc483a" strokeDasharray="14 86" strokeDashoffset="-61" />
          </g>
          <g className="clock-marks" strokeWidth="1.8" strokeLinecap="round">
            {marks.map(angle => <path key={angle} d="M50 14v5" transform={`rotate(${angle} 50 50)`} />)}
          </g>
        </svg>
        <img className="clock-needle" src={CONSOLE_ART + 'timer-hand.png'} alt="" draggable="false" style={{ rotate: `${start + sweep * (1 - remaining)}deg` }} />
      </div>
    </div>
  );
}
