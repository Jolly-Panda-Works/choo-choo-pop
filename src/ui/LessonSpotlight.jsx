import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../i18n.js';
import { ART } from '../board/sprites.js';

const bubbleOutline = 'M 38 32 C 49 12 77 9 99 15 C 120 2 153 3 173 12 C 209 1 232 6 246 15 C 274 8 301 18 305 35 C 321 49 321 65 315 80 C 322 98 319 115 308 126 C 311 148 289 160 258 158 C 232 168 203 165 186 159 C 158 166 130 163 112 157 C 80 165 51 157 39 143 C 24 141 17 129 23 117 C 12 115 6 110 3 104 Q 19 105 23 92 C 11 67 21 39 38 32 Z';

// Fingertip and mouth positions measured as fractions of the original sprite.
const upwardPose = {
  right: { heightRatio: 639 / 440, fingerX: .90, fingerY: .132, slope: .36, mouthY: .41 },
  left: { heightRatio: 681 / 440, fingerX: .06, fingerY: .132, slope: -.56, mouthY: .41 },
};

function aimAtUpperControl(base, rect, side) {
  const pose = upwardPose[side];
  const width = Math.min(base.width * .37, base.height * .24, 188);
  const height = width * pose.heightRatio;
  const targetX = rect.left - base.left + rect.width * (side === 'right' ? .4 : .6);
  const targetY = rect.top - base.top + rect.height / 2;
  const rise = base.height * .29;
  const x = targetX - pose.slope * rise - width * pose.fingerX;
  const y = targetY + rise - height * pose.fingerY;
  return {
    '--lesson-panda-x': `${x}px`,
    '--lesson-panda-y': `${y}px`,
    '--lesson-panda-width': `${width}px`,
    '--lesson-mouth-y': `${y + height * pose.mouthY}px`,
  };
}

export default function LessonSpotlight({ target, title, text, onContinue }) {
  const t = useT();
  const mask = useId();
  const heading = useId();
  const body = useId();
  const paper = useId();
  const layer = useRef(null);
  const button = useRef(null);
  const [layout, setLayout] = useState(null);
  const { cutout, side = 'right', above = false, targetClearance = 0, upperPosition } = layout ?? {};
  const pose = above ? `up-${side}` : side;

  useLayoutEffect(() => {
    const overlay = layer.current;
    const highlight = overlay.parentElement.querySelector(`[data-lesson-target="${target}"]`);
    const update = () => {
      if (!highlight) return;
      const base = overlay.getBoundingClientRect();
      const rect = highlight.getBoundingClientRect();
      const pad = target === 'board' ? 2 : 4;
      const side = rect.left + rect.width / 2 < base.left + base.width / 2 ? 'left' : 'right';
      const above = target !== 'board' && rect.top + rect.height / 2 < base.top + base.height / 3;
      setLayout({
        cutout: { x: rect.left - base.left - pad, y: rect.top - base.top - pad,
          width: rect.width + pad * 2, height: rect.height + pad * 2 },
        side,
        above,
        upperPosition: above ? aimAtUpperControl(base, rect, side) : undefined,
        targetClearance: target === 'board' ? 0 : base.bottom - rect.top + pad + 5,
      });
    };
    const observer = new ResizeObserver(update);
    observer.observe(overlay);
    if (highlight) observer.observe(highlight);
    update();
    button.current.focus({ preventScroll: true });
    return () => observer.disconnect();
  }, [target]);

  return (
    <div ref={layer} className={`lesson-spotlight lesson-spotlight-${target}`} role="dialog" aria-modal="true" aria-labelledby={heading} aria-describedby={body}>
      <svg className="lesson-shade" aria-hidden="true">
        <defs>
          <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <rect width="100%" height="100%" fill="white" />
            {cutout && <rect {...cutout} rx="10" fill="black" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(3, 21, 43, .62)" mask={`url(#${mask})`} />
        {cutout && <rect {...cutout} rx="10" fill="none" stroke="#ffd679" strokeWidth="2" />}
      </svg>
      <div className={`lesson-guide lesson-guide-${side}${above ? ' lesson-guide-above' : ''}`}
        style={{ '--lesson-target-clearance': `${targetClearance}px`, ...upperPosition }}>
        <div className="lesson-panda" aria-hidden="true">
          <img src={ART + `panda/coach-${pose}.webp`} alt="" draggable="false" />
        </div>
        <div className="lesson-instructions">
          <svg className="lesson-cloud" viewBox="0 0 323 170" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id={paper} x2="0" y2="1"><stop stopColor="#fffdf3" /><stop offset="1" stopColor="#ffedc5" /></linearGradient></defs>
            <path d={bubbleOutline} fill={`url(#${paper})`} stroke="#153c60" strokeWidth="5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            <path d={bubbleOutline} fill="none" stroke="#f4b348" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="lesson-copy">
            <h3 id={heading}>{title}</h3>
            <p id={body}>{text}</p>
            <p className="lesson-tap-hint">{t('lessonTap')}</p>
          </div>
        </div>
      </div>
      <button ref={button} className="lesson-tap-target" type="button" onClick={onContinue} aria-label={t('lessonTap')} />
    </div>
  );
}
