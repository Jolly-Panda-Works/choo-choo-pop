import { formatTime, timerFill } from '../game/timing.js';
import { useT } from '../i18n.js';
import { Stars } from './icons.jsx';

export default function SolveTimer({ elapsedMs, freezeRemainingMs, targets, stars }) {
  const t = useT();
  const time = (ms) => t.n(formatTime(ms));
  const frozen = freezeRemainingMs > 0;
  const fill = timerFill(elapsedMs, targets) * 100;
  const thresholds = t('timeTargets', { three: time(targets.threeMs), two: time(targets.twoMs) });

  return (
    <section className={'solve-timer' + (frozen ? ' frozen' : '')} aria-label={t('solveTime')}>
      <div className="timer-current">
        <div className="timer-readout">
          <span className="timer-clock" aria-hidden="true" />
          <div className="timer-readout-copy">
            <span>{frozen ? t('timerFrozen', { n: t.n(Math.ceil(freezeRemainingMs / 1000)) }) : t('solveTime')}</span>
            <b dir="ltr">{time(elapsedMs)}</b>
          </div>
        </div>
        <Stars n={stars} size={25} className="timer-rating" />
      </div>
      <div className="timer-track" role="progressbar" aria-label={t('timeStars')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fill)} aria-valuetext={`${t.n(stars)} / ${t.n(3)} ★`}>
        <div className="timer-fill" style={{ width: fill + '%' }} />
        {[targets.threeMs, targets.twoMs].map((threshold) => (
          <span key={threshold} className="timer-tick" style={{ left: (timerFill(threshold, targets) * 100) + '%' }} />
        ))}
      </div>
      <div className="timer-targets" role="group" aria-label={thresholds}>
        <span aria-hidden="true"><em>{t.n(3)} ★</em><bdi>{time(targets.threeMs)}</bdi></span>
        <span aria-hidden="true"><em>{t.n(2)} ★</em><bdi>{time(targets.twoMs)}</bdi></span>
        <span aria-hidden="true"><em>{t.n(1)} ★</em><bdi>{time(targets.twoMs)}+</bdi></span>
      </div>
    </section>
  );
}
