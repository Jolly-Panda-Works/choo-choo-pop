import { getState, subscribe } from './store.js';

let ctx = null;
let soundsPending;
function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const SOUNDS = [
  ...['click', 'lay', 'undo', 'error', 'open', 'close', 'coins', 'hint', 'win', 'levelup', 'wheel-open', 'wheel-spin'].map(name => name + '.mp3'),
  'rail-place.wav', 'train-whistle.wav', 'train-wheels.wav', 'stage-clear.wav',
];
const buffers = {};
export async function loadSounds() {
  const c = ac();
  if (!c) return;
  soundsPending ??= Promise.all(
    SOUNDS.map(async (file) => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}choo-choo-pop-assets/sfx/${file}`);
        if (res.ok) buffers[file.split('.')[0]] = await c.decodeAudioData(await res.arrayBuffer());
      } catch (e) {
        /* that one sound stays silent */
      }
    }),
  );
  return soundsPending;
}

function play(name, { vol = 0.7, rate = 1, loop = false, duration } = {}) {
  if (!getState().sound || !buffers[name]) return;
  const c = ac();
  const src = c.createBufferSource();
  const g = c.createGain();
  src.buffer = buffers[name];
  src.playbackRate.value = rate;
  src.loop = loop;
  g.gain.value = vol;
  src.connect(g).connect(c.destination);
  const now = c.currentTime;
  src.start(now);
  if (duration) {
    g.gain.setTargetAtTime(0, now + duration * 0.6, duration * 0.1);
    src.stop(now + duration);
  }
  return { src, gain: g.gain };
}

// Background music: one bright loop, streamed from the file (decoding 74 s of it would hold 26 MB in memory).
// Off in Settings and while the app is in the background.
const MUSIC_VOL = 0.22;
let music = null;
let rollingTrains = 0;
function syncMusic() {
  if (!music) return;
  music.volume = rollingTrains && getState().sound ? 0.13 : MUSIC_VOL;
  if (getState().music && !document.hidden) music.play().catch(() => {});
  else music.pause();
}
function startMusic() {
  if (music) return;
  music = new Audio(`${import.meta.env.BASE_URL}choo-choo-pop-assets/music/loop.mp3`);
  music.loop = true;
  syncMusic();
}
/** Browsers only allow sound after a tap, so the music starts on the first one. */
export function setupMusic() {
  subscribe(syncMusic);
  window.addEventListener('pointerdown', startMusic);
  document.addEventListener('visibilitychange', () => {
    syncMusic();
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else ctx.resume();
  });
}

export function buzz(ms = 12) {
  if (getState().vibrate && navigator.vibrate) navigator.vibrate(ms);
}

export const sfx = {
  lay(n = 0) {
    const rate = 0.96 + (n % 4) * 0.035;
    if (!play('rail-place', { vol: 0.34, rate })) play('lay', { rate });
    buzz(8);
  },
  undo() {
    play('undo');
  },
  click() {
    play('click');
    buzz(6);
  },
  open() {
    play('open');
  },
  close() {
    play('close');
  },
  coins() {
    play('coins');
  },
  hint() {
    play('hint', { vol: 0.5 });
  },
  error() {
    play('error');
    buzz(30);
  },
  ready() {
    play('train-wheels', { vol: 0.19, rate: 1.28, duration: 0.18 });
  },
  train() {
    buzz(40);
    const whistle = play('train-whistle', { vol: 0.36, rate: 1.08 });
    const wheels = play('train-wheels', { vol: 0.27, loop: true });
    if (!whistle && !wheels) return;
    rollingTrains++;
    syncMusic();

    return () => {
      const now = ctx.currentTime;
      for (const effect of [whistle, wheels]) {
        if (!effect) continue;
        effect.gain.setTargetAtTime(0, now, 0.025);
        effect.src.stop(now + 0.12);
      }
      rollingTrains--;
      syncMusic();
    };
  },
  win(completedTown = false) {
    if (!play('stage-clear', { vol: 0.38 })) play(completedTown ? 'levelup' : 'win');
  },
  wheelOpen() {
    play('wheel-open');
  },
  wheelSpin() {
    play('wheel-spin', { rate: 1.15 }); // the wheel turns for 4.3 s
  },
};
