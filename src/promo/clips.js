import { getLevel } from '../game/levels.js';

const single = getLevel(6);
const double = getLevel(87);
const [route] = single.lanes.map((lane) => lane.solution);
const routes = double.lanes.map((lane) => lane.solution);
const lastStep = route.slice(-2);

function drawBothRoutes() {
  const paths = routes.map((path) => path.slice(0, 2));
  const cues = [{ at: 0, paths: paths.slice() }];
  const step = 230;
  let at = 1500;
  routes.forEach((route, lane) => {
    for (let length = 2; length < route.length; length++, at += step) {
      cues.push({ at, paths: paths.slice(), lay: at > 1500, finger: route.slice(length - 1, length + 1), duration: step });
      paths[lane] = route.slice(0, length + 1);
    }
  });
  return [...cues, { at, paths: routes, lay: true }, { at: at + 450, run: true }, { at: at + 3150, end: true }];
}

export const clips = [
  {
    id: 'a-or-b',
    title: 'کدوم مسیر درسته؟',
    hook: 'کدوم مسیر درسته؟',
    pose: 'point',
    level: single,
    seconds: 13,
    cues: [
      { at: 0, paths: [[]] },
      { at: 1000, paths: [[3, 4, 5, 8]], caption: 'مسیر A' },
      { at: 3400, paths: [route], caption: 'مسیر B' },
      { at: 6300, caption: 'جواب مسیر B بود!', run: true },
      { at: 9450, end: true },
    ],
  },
  {
    id: 'one-rail',
    title: 'یک ریل تا رسیدن!',
    hook: 'فقط یک ریل مونده!',
    pose: 'whistle',
    level: single,
    seconds: 12,
    cues: [
      { at: 0, paths: [route.slice(0, -1)] },
      { at: 2700, finger: lastStep, duration: 480 },
      { at: 3180, paths: [route], lay: true },
      { at: 3750, caption: 'بزن بریم!', run: true },
      { at: 8000, end: true },
    ],
  },
  {
    id: 'two-trains',
    title: 'این بار دو تا قطار داری',
    hook: 'این بار دو تا قطار داری!',
    pose: 'wave',
    level: double,
    seconds: 13,
    cues: drawBothRoutes(),
  },
];
