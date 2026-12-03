import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSave, update, refreshMissions, currentLang } from './store.js';
import { useT } from './i18n.js';
import { levelCount, getLevel } from './game/levels.js';
import { stageOfLevel } from './game/stages.js';
import { isTutorial } from './game/tutorial.js';
import { ART } from './board/sprites.js';
import { IS_IRANIAN_STORE, MOCK_SERVICES } from './config.js';
import { getAdReward, subscribeAdReward } from './services/ads.js';
import { PlatformOverlay } from './services/platform.jsx';
import { screenViewed } from './services/analytics.js';
import Home from './screens/Home.jsx';
import Game from './screens/Game.jsx';
import Settings from './screens/Settings.jsx';
import Shop from './screens/Shop.jsx';
import Story from './screens/Story.jsx';
import CoinShop from './screens/CoinShop.jsx';
import Missions from './screens/Missions.jsx';
import SpinWheel from './screens/SpinWheel.jsx';
import Customize from './screens/Customize.jsx';
import BootScreen from './ui/BootScreen.jsx';
import AdHost from './ui/AdHost.jsx';
import AdRewardPopup from './ui/AdRewardPopup.jsx';
import StartPopup from './ui/StartPopup.jsx';
import { Icon, IconDefs, CoinChip } from './ui/icons.jsx';
import HomeScene from './ui/HomeScene.jsx';
import CloudWipe, { CLOSE_MS, OPEN_MS } from './ui/CloudWipe.jsx';

const STAGE_GROUNDS = [
  'ground-meadow-v1.jpg',
  'ground-lakeshore-v1.jpg',
  'ground-hills-v1.jpg',
  'ground-waterfall-v1.jpg',
  'ground-moss-v1.jpg',
  'ground-clover-v1.jpg',
];
const POPUP_CLOSE_MS = 200; // the popleave animation in styles.css
const COIN_LINK = new Set(['shop', 'missions', 'settings', 'custom']);

export default function App({ initialLevel } = {}) {
  const save = useSave();
  const t = useT();
  const adReward = useSyncExternalStore(subscribeAdReward, getAdReward);
  const testLevel = import.meta.env.DEV && initialLevel;
  const [booting, setBooting] = useState(!testLevel);
  // first launch: the story, then straight into level 1
  const [screen, setScreen] = useState(() => testLevel
    ? { name: 'game', level: testLevel }
    : { name: save.storySeen ? 'home' : 'story' });
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const gameBack = useRef(null);
  const timers = useRef([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  // shop and coin popups open ON the current screen (no screen change) and close back to it
  const [overlay, setOverlay] = useState(null);
  const [wheelCoinsInFlight, setWheelCoinsInFlight] = useState(0);
  useEffect(() => { if (!booting) screenViewed(overlay || screen.name); }, [overlay, screen.name, booting]);
  const overlayRef = useRef(null);
  overlayRef.current = overlay;
  // the start popup of a station opens on the screen that asked for it; the game loads only after Play
  const [startLevel, setStartLevel] = useState(1);
  const askStart = (level) => {
    setStartLevel(level);
    setOverlay('start');
  };
  // popups play their closing animation before they leave; `next` opens another one right after
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);
  const closeOverlay = (next = null) => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    timers.current.push(
      setTimeout(() => {
        leavingRef.current = false;
        setLeaving(false);
        setOverlay(next);
      }, POPUP_CLOSE_MS),
    );
  };
  const closeStart = () => {
    closeOverlay();
    if (screenRef.current.name === 'game') replace('home');
  };

  useEffect(() => {
    document.documentElement.lang = t.lang;
    document.documentElement.dir = t.dir;
    document.documentElement.classList.toggle('ed-fa', t.lang === 'fa');
    document.title = t('title');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.lang, t.dir]);

  // portrait only (the manifest already locks it; this covers other runtimes)
  useEffect(() => {
    try {
      screen.orientation?.lock?.('portrait')?.catch(() => {});
    } catch (e) {
      /* not supported */
    }
  }, []);

  // Scene changes happen while the cloud wipe covers the screen.
  const [wipe, setWipe] = useState('idle');
  const busy = useRef(false);
  const withWipe = (change) => {
    if (busy.current) return;
    busy.current = true;
    setWipe('in');
    timers.current.push(
      setTimeout(() => {
        change();
        setWipe('out');
        timers.current.push(
          setTimeout(() => {
            setWipe('idle');
            busy.current = false;
          }, OPEN_MS),
        );
      }, CLOSE_MS),
    );
  };

  const replace = (name, extra = {}) =>
    withWipe(() => setScreen({ name, ...extra }));

  // the new language comes up under the clouds, on Home
  const changeLang = () =>
    withWipe(() => {
      update({ lang: currentLang() === 'fa' ? 'en' : 'fa' });
      setOverlay(null);
      setScreen({ name: 'home' });
    });

  useEffect(() => {
    refreshMissions();
  }, []);

  const nextLevel = Math.min(save.unlocked, levelCount);
  const finishStory = () => {
    update({ storySeen: true });
    replace('game', { level: 1 });
  };

  // Android back button
  useEffect(() => {
    let handle;
    (async () => {
      try {
        const { Capacitor } = await import('@capacitor/core');
        if (!Capacitor.isNativePlatform()) return;
        const { App: CapApp } = await import('@capacitor/app');
        handle = await CapApp.addListener('backButton', () => {
          if (getAdReward()) return;
          const s = screenRef.current;
          if (overlayRef.current === 'start') closeStart();
          else if (overlayRef.current) closeOverlay();
          else if (s.name === 'home') CapApp.exitApp();
          else if (s.name === 'story') finishStory();
          else if (s.name === 'game') gameBack.current?.();
          else replace('home');
        });
      } catch (e) {
        /* web build */
      }
    })();
    return () => handle?.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inGame = screen.name === 'game';
  const stage = inGame ? stageOfLevel(screen.level) : null;
  const ground = STAGE_GROUNDS[stage - 1];
  const groundSrc = ground ? ART + 'tiles/' + ground : undefined;
  const openCoins = () => setOverlay('coins');
  return (
    <div className={'app on-' + screen.name + (overlay ? ' popup-open' : '') + (leaving ? ' popup-leaving' : '')}>
      <IconDefs />
      {screen.name === 'story' && <HomeScene />}
      <div className="rotate-hint"><Icon name="repeat" /> {t('portraitOnly')}</div>
      {screen.name === 'home' && (
        <Home
          onPlay={() => replace('game', { level: nextLevel })}
          onMissions={() => setOverlay('missions')}
          onShop={() => setOverlay('shop')}
          onSettings={() => setOverlay('settings')}
          onSpin={() => setOverlay('spin')}
          onCustomize={() => setOverlay('custom')}
        />
      )}
      {inGame && (
        <Game
          key={screen.level}
          paused={!!overlay || !!adReward}
          levelNo={screen.level}
          startPicks={screen.picks}
          groundSrc={groundSrc}
          onExit={() => replace('home')}
          onNext={() => askStart(Math.min(levelCount, screen.level + 1))}
          onShop={() => setOverlay('shop')}
          backRef={gameBack}
        />
      )}
      {screen.name === 'story' && <Story onDone={finishStory} />}
      {overlay === 'settings' && (
        <Settings
          onBack={() => closeOverlay()}
          onLang={IS_IRANIAN_STORE ? undefined : changeLang}
        />
      )}
      {overlay === 'start' && (
        <StartPopup
          key={startLevel}
          levelNo={startLevel}
          stars={save.stars[startLevel] || 0}
          tutorial={isTutorial(getLevel(startLevel))}
          onPlay={(picks) => {
            closeOverlay();
            replace('game', { level: startLevel, picks });
          }}
          onClose={closeStart}
        />
      )}
      {overlay === 'custom' && <Customize onBack={() => closeOverlay()} />}
      {overlay === 'spin' && <SpinWheel onBack={() => closeOverlay()} onCoinsInFlight={setWheelCoinsInFlight} />}
      {overlay === 'missions' && <Missions onBack={() => closeOverlay()} />}
      {overlay === 'shop' && <Shop onBack={() => closeOverlay()} />}
      {overlay === 'coins' && <CoinShop onBack={() => closeOverlay()} />}
      {/* the balance stays in sight over the dim layer; it opens the coin shop only from popups that are safe to leave */}
      {(overlay || screen.name === 'home') && (
        <CoinChip
          className={overlay ? 'over-coins' : ''}
          amount={t.n(save.coins - (overlay === 'spin' ? wheelCoinsInFlight : 0))}
          onClick={overlay ? (COIN_LINK.has(overlay) ? () => closeOverlay('coins') : undefined) : openCoins}
          label={t('coins')}
        />
      )}
      <CloudWipe phase={wipe} />
      {MOCK_SERVICES && <AdHost />}
      <PlatformOverlay />
      <AdRewardPopup reward={adReward} />
      {booting && <BootScreen onDone={() => setBooting(false)} />}
    </div>
  );
}
