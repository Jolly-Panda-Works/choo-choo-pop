import { getLevel, levelCount } from '../game/levels.js';
import { POWERUP_TEACH, STAGE_SIZE, TIMER_FIRST_LEVEL } from '../game/constants.js';
import { CONTROL_LESSONS } from '../game/introductions.js';
import { boardSignature, freshBoard } from '../game/boardState.js';
import { timeTargets } from '../game/timing.js';

const firstLevel = (matches) => {
  for (let n = 1; n <= levelCount; n++) if (matches(getLevel(n))) return n;
  throw new Error('Test scenario has no matching level.');
};

export const testScenarios = [
  { id: 'all', level: firstLevel((level) => level.lanes.length === 2 && level.fixed.length && level.walls.length), title: 'همهٔ امکانات در یک مرحله', description: 'هر دو سوپرپاور، تایمر، یادداشت، دیوار، ریل ثابت و دو قطار' },
  { id: 'quick-win', level: 87, title: 'تست سریع حرکت و برد', description: 'یک ریل مانده. «راهنما» را بزن تا دو قطار، صدا و جشن برد را ببینی.', nearWin: true },
  { id: 'stage-boundary', level: STAGE_SIZE, title: 'شماره‌گذاری در مرز دو بخش', description: 'با «راهنما» ایستگاه ۲۰ را تمام کن و شمارهٔ ایستگاه بعد را ببین.', nearWin: true },
  { id: 'between-level-ad', level: 87, title: 'تبلیغ بین مراحل', description: '«راهنما» را بزن و بعد از برد، «ایستگاه بعد» را انتخاب کن تا تبلیغ آزمایشی باز شود.', nearWin: true, adDueAfterWin: true },
  { id: 'two-star-win', level: 87, title: 'برد با دو ستاره', description: '«راهنما» را بزن تا دو ستاره روشن و جای ستارهٔ سوم خاموش بماند.', nearWin: true, pastThreeStarTime: true },
  { id: 'tutorial', level: 1, title: 'آموزش ابتدایی', description: 'ریل‌گذاری، برگشت، ازنو و شروع دوباره' },
  { id: 'star', level: firstLevel((level) => level.given.length > 0), title: 'خانهٔ ستاره‌دار', description: 'مسیر باید از خانهٔ ستاره‌دار بگذرد.' },
  { id: 'hint', level: CONTROL_LESSONS.find((lesson) => lesson.id === 'hint').level, title: 'معرفی راهنما', description: 'با راهنما یک خانه از مسیر درست اضافه کن.' },
  { id: 'notes', level: CONTROL_LESSONS.find((lesson) => lesson.id === 'notes').level, title: 'معرفی یادداشت', description: 'خانه‌ها را برای حل معما علامت بزن.' },
  { id: 'timer', level: TIMER_FIRST_LEVEL, title: 'معرفی تایمر', description: 'زمان حل و تأثیرش روی تعداد ستاره‌ها' },
  { id: 'panda-first-star', level: 87, title: 'پاندای تایمر، ایستگاه اول', description: 'چند ثانیه تا خاموش شدن اولین ستاره', nearStar: 'threeMs' },
  { id: 'panda-second-star', level: 87, title: 'پاندای تایمر، ایستگاه دوم', description: 'چند ثانیه تا خاموش شدن دومین ستاره', nearStar: 'twoMs' },
  { id: 'freeze', level: POWERUP_TEACH.freeze, title: 'معرفی توقف زمان', description: 'تایمر را با سوپرپاور اول ۱۰ ثانیه متوقف کن.' },
  { id: 'peek', level: POWERUP_TEACH.peek, title: 'معرفی رد نورانی و ریل ثابت', description: 'چند خانهٔ بعدی مسیر را ببین و از ریل ثابت عبور کن.' },
  { id: 'wall', level: firstLevel((level) => level.walls.length > 0), title: 'معرفی دیوار', description: 'ریل را دور لبه‌های بسته بکش.' },
  { id: 'three-trains', level: firstLevel((level) => level.lanes.length === 3), title: 'اولین مرحلهٔ سه‌قطاری', description: 'برای هر سه قطار مسیر جدا پیدا کن.' },
];

export function testProgress({ level, nearWin, nearStar, pastThreeStarTime, adDueAfterWin }) {
  const puzzle = getLevel(level);
  const introduced = CONTROL_LESSONS.filter((lesson) => lesson.level < level).map((lesson) => lesson.id);
  for (let n = 1; n < level; n++) {
    const lesson = getLevel(n).lesson;
    if (lesson) introduced.push(lesson);
  }
  const taught = Object.fromEntries(Object.entries(POWERUP_TEACH)
    .filter(([, first]) => first < level).map(([id]) => [id, true]));
  const drafts = {};
  if (nearWin) {
    const paths = puzzle.lanes.map((lane, i) => i === puzzle.lanes.length - 1 ? lane.solution.slice(0, -1) : lane.solution);
    drafts[level] = {
      signature: boardSignature(puzzle), present: { paths, notes: {} }, past: [], future: [],
      elapsedMs: pastThreeStarTime ? timeTargets(puzzle).threeMs + 1000 : 0,
    };
  } else if (nearStar) {
    drafts[level] = {
      signature: boardSignature(puzzle), present: freshBoard(puzzle), past: [], future: [],
      elapsedMs: timeTargets(puzzle)[nearStar] - 7000,
    };
  }
  return {
    storySeen: true,
    adsRemoved: !adDueAfterWin,
    ...(adDueAfterWin ? { adCount: 3, adTarget: 4 } : {}),
    unlocked: level,
    coins: 3000,
    hints: 25,
    powerups: { freeze: 12, peek: 12 },
    uiTaught: Object.fromEntries(introduced.map((id) => [id, true])),
    taught,
    drafts,
  };
}
