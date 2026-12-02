import { useLayoutEffect, useRef } from 'react';
import { timerFill, timerPandaFace } from '../game/timing.js';
import { useT } from '../i18n.js';
import { MAP_ART, UI_ART } from '../board/sprites.js';

const position = (remaining) => (1 - remaining) * 100 + '%';

function TimerStar({ lit }) {
  const star = useRef(null);
  const light = useRef(null);
  const wasLit = useRef(lit);

  useLayoutEffect(() => {
    const lost = wasLit.current && !lit;
    wasLit.current = lit;
    if (!lost || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const scale = star.current.animate([
      { transform: 'scale(1)' },
      { transform: 'scale(1.38)', offset: 0.29, easing: 'ease-out' },
      { transform: 'scale(1)' },
    ], { duration: 540 });
    const fade = light.current.animate([
      { opacity: 1 },
      { opacity: 1, offset: 0.29 },
      { opacity: 0, offset: 0.68 },
      { opacity: 0 },
    ], { duration: 540 });
    return () => { scale.cancel(); fade.cancel(); };
  }, [lit]);

  return (
    <span ref={star} className={'timer-star' + (lit ? '' : ' off')}>
      <img src={MAP_ART + 'ui/star-grey.webp'} alt="" draggable="false" />
      <img ref={light} className="timer-star-light" src={MAP_ART + 'ui/star-gold.webp'} alt="" draggable="false" />
    </span>
  );
}

export default function SolveTimer({ elapsedMs, freezeRemainingMs, targets, stars }) {
  const t = useT();
  const frozen = freezeRemainingMs > 0;
  const remaining = timerFill(elapsedMs, targets);
  const face = timerPandaFace(elapsedMs, targets, frozen);

  return (
    <div className={'solve-timer' + (frozen ? ' frozen' : '')}>
      <div className="timer-rails" role="progressbar" aria-label={t('timeStars')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(remaining * 100)} aria-valuetext={`${t.n(stars)} / ${t.n(3)} ★${frozen ? ' · ' + t('pw_freeze') : ''}`} />
      <div aria-hidden="true">
        <img className="timer-ice-track" src={UI_ART + 'timer-ice-track.png'} alt="" draggable="false" />
        {[targets.threeMs, targets.twoMs].map(threshold => (
          <span key={threshold} className={'timer-stop' + (elapsedMs > threshold ? ' passed' : '')} style={{ insetInlineStart: position(timerFill(threshold, targets)) }} />
        ))}
        <span className="timer-marker" style={{ insetInlineStart: position(remaining) }}>
          <span key={face} className="panda-face timer-panda-face" data-face={face} style={{
            backgroundPosition: `${face % 3 * 50}% ${face < 3 ? 0 : 100}%`,
          }} />
          <span className="timer-stars">
            {[1, 2, 3].map(value => <TimerStar key={value} lit={value <= stars} />)}
          </span>
        </span>
      </div>
    </div>
  );
}
