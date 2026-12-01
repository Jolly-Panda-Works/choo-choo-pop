import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import BoardCanvas from '../board/BoardCanvas.jsx';
import { ART, loadSprites } from '../board/sprites.js';
import { evaluate } from '../game/logic.js';
import { loadSounds, sfx } from '../audio.js';
import HomeScene from '../ui/HomeScene.jsx';
import Logotype from '../ui/Logotype.jsx';
import Panda from '../ui/Panda.jsx';
import { clips } from './clips.js';
import '@fontsource-variable/vazirmatn/wght.css';
import '../styles.css';
import './promo.css';

const params = new URLSearchParams(location.search);
const captureOnly = params.get('capture') === '1';
const initialClip = clips.find((clip) => clip.id === params.get('clip')) ?? clips[0];
const captureUrl = (clip) => '?' + new URLSearchParams({ capture: '1', clip: clip.id });
const faNumber = new Intl.NumberFormat('fa-IR', { useGrouping: false });

function Recorder() {
  const [clip, setClip] = useState(initialClip);
  const [frame, setFrame] = useState(initialClip.cues[0]);
  const [status, setStatus] = useState('loading');
  const [take, setTake] = useState(0);
  const [arrived, setArrived] = useState(false);
  const [size, setSize] = useState(null);
  const section = useRef(null);
  const timers = useRef([]);
  const audio = useRef(null);

  function clearTake() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }

  useEffect(() => {
    let active = true;
    Promise.all([loadSprites(), document.fonts.load('900 32px "Vazirmatn Variable"')])
      .then(() => active && setStatus('ready'))
      .catch(() => active && setStatus('error'));
    return () => {
      active = false;
      clearTake();
    };
  }, []);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const scale = window.devicePixelRatio || 1;
      setSize([Math.round(width * scale), Math.round(height * scale)]);
    });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, []);

  function select(next) {
    clearTake();
    setClip(next);
    setFrame(next.cues[0]);
    setArrived(false);
    setTake((n) => n + 1);
    if (status !== 'loading' && status !== 'error') setStatus('ready');
    const query = new URLSearchParams(location.search);
    query.set('clip', next.id);
    history.replaceState(null, '', '?' + query);
  }

  function play() {
    if (status === 'loading' || status === 'error') return;
    if (!audio.current) audio.current = loadSounds().catch(() => {});
    clearTake();
    setFrame(clip.cues[0]);
    setArrived(false);
    setTake((n) => n + 1);
    setStatus('playing');
    const later = (callback, at) => timers.current.push(setTimeout(callback, at));
    for (const cue of clip.cues.slice(1)) {
      later(() => {
        setFrame((previous) => ({
          ...previous,
          ...cue,
          finger: cue.finger,
          startedAt: performance.now(),
        }));
        if (cue.lay) sfx.lay();
      }, cue.at);
    }
    later(() => setStatus('finished'), clip.seconds * 1000);
  }

  useEffect(() => {
    function shortcuts(event) {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return;
      if (event.code === 'Space' && !event.target.closest('button, a')) {
        event.preventDefault();
        play();
      }
      if (['Digit1', 'Digit2', 'Digit3'].includes(event.code)) select(clips[Number(event.code.at(-1)) - 1]);
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [clip, status]);

  const disabled = status === 'loading' || status === 'error';
  const coach = frame.finger ? {
    ghost: { cells: frame.finger, duration: frame.duration, startedAt: frame.startedAt },
  } : null;

  return (
    <main className={captureOnly ? 'promo-shell capture-only' : 'promo-shell'}>
      {!captureOnly && (
        <aside className="promo-controls" aria-label="کنترل‌های ضبط">
          <h1>دموی تبلیغاتی هو هو چی چی</h1>
          <fieldset>
            <legend>انتخاب کلیپ</legend>
            {clips.map((item, index) => (
              <label key={item.id}>
                <input type="radio" name="clip" checked={clip === item} onChange={() => select(item)} />
                <span>{faNumber.format(index + 1)}. {item.title}</span>
                <small>{faNumber.format(item.seconds)} ثانیه</small>
              </label>
            ))}
          </fieldset>
          <button type="button" className="promo-play" onClick={play} disabled={disabled}>
            {status === 'ready' || disabled ? 'پخش کلیپ' : 'پخش از ابتدا'}
          </button>
          <a className="promo-detach" href={captureUrl(clip)} target="_blank" rel="noopener">باز کردن قاب ضبط در زبانهٔ جدا ↗</a>
          <p>در Bandicam حالت ضبط یک محدودهٔ صفحه را انتخاب کن و فقط قاب بازی را بگیر.</p>
          <p>در زبانهٔ جدا با Space یا کلیک روی قاب، کلیپ از اول پخش می‌شود. کلیدهای ۱ تا ۳ کلیپ را عوض می‌کنند.</p>
          {size && <p>اندازهٔ قاب روی نمایشگر <bdi>{size.join(' × ')}</bdi> پیکسل</p>}
          <output aria-live="polite">{{ loading: 'در حال بارگذاری بازی…', ready: 'آمادهٔ ضبط', playing: 'در حال پخش', finished: 'کلیپ تمام شد', error: 'آرت بازی بارگذاری نشد. صفحه را دوباره باز کن.' }[status]}</output>
        </aside>
      )}
      <div className="promo-preview">
        <section
          ref={section}
          id="capture-frame"
          className="app promo-frame"
          aria-label="قاب عمودی ضبط بازی"
          onClick={captureOnly ? play : undefined}
        >
          <HomeScene decor />
          {frame.end ? (
            <div className="promo-end">
              <Logotype />
              <Panda pose="cheer" size={140} />
              <p>دانلود از کافه‌بازار و مایکت</p>
            </div>
          ) : (
            <>
              <header className="promo-hook"><h2>{clip.hook}</h2></header>
              <div className="promo-board">
                {!disabled && (
                  <BoardCanvas
                    key={take}
                    level={clip.level}
                    paths={frame.paths}
                    evalResult={evaluate(clip.level, frame.paths)}
                    phase={frame.run ? 'run' : 'play'}
                    skin="classic"
                    railSkin="classic"
                    coach={coach}
                    interactive={false}
                    onRunDone={() => { sfx.win(); setArrived(true); }}
                  />
                )}
              </div>
              <footer className="promo-reaction">
                {arrived && <span className="station-burst" aria-hidden="true" />}
                <Panda pose={arrived ? 'cheer' : clip.pose} className={arrived ? 'celebrating-panda' : ''} size={112} />
                <p>{frame.caption ?? (disabled ? status === 'loading' ? 'در حال بارگذاری…' : 'صفحه را دوباره باز کن' : '')}</p>
              </footer>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Recorder />);
