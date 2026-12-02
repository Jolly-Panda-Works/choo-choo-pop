import { useSyncExternalStore } from 'react';
import {
  START_HINTS,
  START_COINS,
  TUTORIAL_LEVELS,
  COIN_BASE,
  COINS_PER_STAR,
  AD_EVERY,
  START_POWERUPS,
  DEFAULT_LANG,
  IS_WEB_DEMO,
  IS_IRANIAN_STORE,
  MOCK_SERVICES,
} from './config.js';
import { dayKey, syncMissions, bumpMissions, earnedReward } from './game/missions.js';
import { track } from './services/analytics.js';
import { POWERUP_PACKS, purchasePowerupPack } from './game/powerupPacks.js';
import { demoLanguage, demoHintSpend, demoSocialReward } from './demo/rules.js';
import { levelCount } from './game/levels.js';

const KEY = IS_WEB_DEMO ? 'choochoopop.demo.v1' : 'choochoopop.save.v3';
const OLD_KEY = 'choochoopop.save.v2';
const LOCAL_TEST = import.meta.env.DEV && typeof location !== 'undefined' && location.pathname.endsWith('/test.html');

const pickAdTarget = () => AD_EVERY[Math.floor(Math.random() * AD_EVERY.length)];

const defaults = () => ({
  unlocked: 1, // highest level number the player may play
  stars: {}, // level number -> 1..3
  hints: START_HINTS,
  demoHints: 5,
  demoSocialClaimed: [],
  demoSocialPending: null,
  demoVerifiedGrants: [],
  coins: START_COINS,
  sound: true,
  music: true,
  vibrate: true,
  storySeen: false,
  adsRemoved: false,
  adCount: 0, // finished levels since the last ad
  adTarget: pickAdTarget(),
  trainSkin: 'classic',
  railSkin: 'classic',
  ownedRail: ['classic'],
  starsSpent: 0,
  uiTaught: {},
  drafts: {},
  taught: {}, // power-ups whose lesson was seen
  pandaSkin: 'classic',
  ownedTrain: ['classic'],
  ownedPanda: ['classic'],
  powerups: { freeze: START_POWERUPS, peek: START_POWERUPS },
  mis: null, // missions, see game/missions.js
  lastSpin: '', // day of the last free spin of the wheel
  adSpins: null, // { day, used } for rewarded spins
  lang: null, // 'en' | 'fa', null = the default of this build
});

function load() {
  if (LOCAL_TEST) return defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const o = JSON.parse(raw);
      return { ...defaults(), ...o, powerups: { ...defaults().powerups, ...(o.powerups || {}) } };
    }
    // migrate the old single-stage save (levels, stars, hints, settings)
    const old = localStorage.getItem(OLD_KEY);
    if (old && !IS_WEB_DEMO) {
      const o = JSON.parse(old);
      return { ...defaults(), ...o, storySeen: true };
    }
  } catch (e) {
    /* ignore */
  }
  return defaults();
}

let state = load();
const listeners = new Set();

function persist() {
  if (LOCAL_TEST) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    /* storage unavailable */
  }
}

export const getState = () => state;
function earned(currency_type, amount, source, balance_after) {
  if (amount > 0) track('currency_earned', { currency_type, amount, source, balance_after });
}

function purchased(item_id, item_category, quantity, currency_type, price, balance_after) {
  track('currency_spent', { currency_type, amount: price, item_id, balance_after });
  track('item_purchased', { item_id, item_category, quantity, currency_type, price });
}

function blocked(item_id, price, currency_type, balance) {
  track('purchase_blocked', { item_id, price, currency_type, balance });
  return false;
}

function rewardClaimed(source, reward_id, reward) {
  const powerup_id = reward.powerup || reward.power;
  track('reward_claimed', { source, reward_id, coins: reward.coins || 0, hints: reward.hints || 0,
    ...(powerup_id ? { powerup_id, quantity: 1 } : {}) });
  earned('coin', reward.coins, source, state.coins);
}

export function spendDemoHint() {
  const patch = demoHintSpend(state);
  if (!patch) return false;
  update(patch);
  return true;
}
export function claimDemoSocial(reward) {
  const patch = demoSocialReward(state, reward);
  if (!patch) return false;
  update(patch);
  rewardClaimed("demo_social", "telegram", { hints: reward.amount });
  return true;
}
export function currentLang() {
  if (IS_WEB_DEMO) return demoLanguage(typeof navigator === 'undefined' ? [] : navigator.languages || [navigator.language]);
  if (IS_IRANIAN_STORE) return 'fa';
  return state.lang || DEFAULT_LANG;
}
export const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function update(patch) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  persist();
  listeners.forEach((l) => l());
}
export function useSave() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

/**
 * Record a finished level.
 * Coins: first clear = base(difficulty) + 5 per star; clearing again with more stars pays 5 per extra star.
 * Returns { first, coins }.
 */
export function completeLevel(level, stars, difficulty = 1) {
  const previousStars = state.stars[level] || 0;
  let res = { first: false, coins: 0 };
  update((s) => {
    const prev = s.stars[level] || 0;
    const first = prev === 0;
    const coins = first ? COIN_BASE[difficulty] + COINS_PER_STAR * stars : Math.max(0, stars - prev) * COINS_PER_STAR;
    res = { first, coins };
    return {
      stars: { ...s.stars, [level]: Math.max(prev, stars) },
      unlocked: Math.min(levelCount, Math.max(s.unlocked, level + 1)),
      coins: s.coins + coins,
    };
  });
  earned('coin', res.coins, 'level', state.coins);
  earned('star', stars - previousStars, 'level', starBalance());
  return res;
}

export const spendPowerup = (id) => {
  if ((state.powerups[id] || 0) <= 0) return false;
  update((s) => ({ powerups: { ...s.powerups, [id]: s.powerups[id] - 1 } }));
  return true;
};
export function buyPowerup(packId) {
  const patch = purchasePowerupPack(state, packId);
  const pack = POWERUP_PACKS.find(p => p.id === packId);
  if (!patch) {
    if (pack && state.taught[pack.power] && state.coins < pack.price) return blocked(packId, pack.price, 'coin', state.coins);
    return false;
  }
  update(patch); // deduct coins and grant the pack together in one saved update
  purchased(packId, 'powerup', pack.count, 'coin', pack.price, state.coins);
  return true;
}

// ---- lucky wheel
export const DAILY_AD_SPINS = 5;

export const spinReady = (s = state, today = dayKey()) => s.lastSpin !== today;

export function adSpinsRemaining(s = state, today = dayKey()) {
  return s.adSpins?.day === today ? Math.max(0, DAILY_AD_SPINS - s.adSpins.used) : DAILY_AD_SPINS;
}

export function redeemWheelSpin(kind, prize) {
  const today = dayKey();
  const remaining = adSpinsRemaining(state, today);
  if (kind === 'free' ? !spinReady(state, today) : remaining === 0) return false;

  const allowance = kind === 'free'
    ? { lastSpin: today }
    : { adSpins: { day: today, used: DAILY_AD_SPINS - remaining + 1 } };
  // Save the allowance and prize together so closing during the animation keeps the prize.
  update((s) => ({
    ...allowance,
    coins: s.coins + (prize.coins || 0),
    hints: s.hints + (prize.hints || 0),
    powerups: prize.power ? { ...s.powerups, [prize.power]: (s.powerups[prize.power] || 0) + 1 } : s.powerups,
  }));
  rewardClaimed('wheel', kind, prize);
  return true;
}

// ---- missions
/** Make sure today's / this week's missions exist and count today as a visit. Safe to call any time. */
export function refreshMissions() {
  const today = dayKey();
  const synced = syncMissions(state.mis, today, state.unlocked);
  const next = bumpMissions(synced, 'visit', 1, today);
  if (next !== state.mis) update({ mis: next });
}
/** ev: win | stars | perfect | nohint | nomistake | coins | powerup */
export function trackMission(ev, amount = 1) {
  if (amount <= 0) return;
  const today = dayKey();
  const synced = syncMissions(state.mis, today, state.unlocked);
  update({ mis: bumpMissions(synced, ev, amount, today) });
}
/** list: 'daily' | 'weekly'. Pays the reward of one finished mission. Returns the reward or null. */
export function claimMission(list, id) {
  const m = state.mis;
  const item = m?.[list].find((x) => x.id === id);
  if (!item || item.claimed || item.p < item.target) return null;
  const r = earnedReward(item.reward, state.taught);
  update((s) => ({
    coins: s.coins + (r.coins || 0),
    hints: s.hints + (r.hints || 0),
    powerups: r.powerup ? { ...s.powerups, [r.powerup]: (s.powerups[r.powerup] || 0) + 1 } : s.powerups,
    mis: { ...s.mis, [list]: s.mis[list].map((x) => (x.id === id ? { ...x, claimed: true } : x)) },
  }));
  rewardClaimed('mission', id, r);
  return r;
}

export const spendHint = () => update((s) => ({ hints: Math.max(0, s.hints - 1) }));
export const addHints = (n) => update((s) => ({ hints: s.hints + n }));
export function addCoins(n, source = 'ad') {
  update(s => ({ coins: s.coins + n }));
  earned('coin', n, source, state.coins);
}

/** Pay with coins. Returns false (and changes nothing) when there are not enough. */
export function spendCoins(n) {
  if (state.coins < n) return false;
  update((s) => ({ coins: s.coins - n }));
  return true;
}

export function buyHintPack(pack) {
  if (state.coins < pack.price) return blocked(pack.id, pack.price, 'coin', state.coins);
  update(s => ({ coins: s.coins - pack.price, hints: s.hints + pack.hints }));
  purchased(pack.id, 'hint', pack.hints, 'coin', pack.price, state.coins);
  return true;
}

/**
 * Count a finished level towards the next ad. Leave the counter at the target
 * until an ad actually shows so a no-fill does not use up the interval.
 */
export function tickAdCounter(levelNo) {
  if ((!IS_IRANIAN_STORE && !MOCK_SERVICES) || state.adsRemoved || levelNo <= TUTORIAL_LEVELS) return false;
  const adTarget = AD_EVERY.includes(state.adTarget) ? state.adTarget : pickAdTarget();
  const adCount = Math.min(state.adCount + 1, adTarget);
  update({ adCount, adTarget });
  return adCount === adTarget;
}

export function resetAdCounter() {
  update({ adCount: 0, adTarget: pickAdTarget() });
}

export const starBalance = (s = state) => totalStars(s) - (s.starsSpent || 0);
const OWNED = { train: 'ownedTrain', rail: 'ownedRail' };
const CURRENT = { train: 'trainSkin', rail: 'railSkin' };
/** Looks are paid with stars earned from stations, never coins. */
export function buyLook(kind, skin) {
  if (starBalance() < skin.stars) return blocked(skin.id, skin.stars, 'star', starBalance());
  update((s) => ({ starsSpent: (s.starsSpent || 0) + skin.stars, [OWNED[kind]]: [...s[OWNED[kind]], skin.id] }));
  purchased(skin.id, kind, 1, 'star', skin.stars, starBalance());
  return true;
}
export const equipLook = (kind, id) => update({ [CURRENT[kind]]: id });
export const markTaught = (id) => update((s) => ({ taught: { ...s.taught, [id]: true } }));
export const totalStars = (s) => Object.values(s.stars).reduce((a, b) => a + b, 0);
export const starsInRange = (s, from, to) => {
  let n = 0;
  for (let i = from; i <= to; i++) n += s.stars[i] || 0;
  return n;
};

export const saveDraft = (level, draft) => update(s => ({ drafts: { ...s.drafts, [level]: draft } }));
export const clearDraft = level => update(s => { const drafts={...s.drafts}; delete drafts[level]; return {drafts}; });

export const markUiTaught = id => update(s => ({uiTaught:{...s.uiTaught,[id]:true}}));
