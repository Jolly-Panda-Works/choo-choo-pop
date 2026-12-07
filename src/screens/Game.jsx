import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { track, firstPlay } from '../services/analytics.js';
import { getState, update, totalStars } from '../store.js';
import BoardCanvas from '../board/BoardCanvas.jsx';
import { loadSprites, loadLook, holdSprites, loadGroundTexture, UI_ART } from '../board/sprites.js';
import Panda from '../ui/Panda.jsx';
import { ua } from '../anim/ua.js';
import Modal from '../ui/Modal.jsx';
import LeaveStationPopup from '../ui/LeaveStationPopup.jsx';
import LessonSpotlight from '../ui/LessonSpotlight.jsx';
import { CONSOLE_ART, ConsoleButton, ConsoleClock, ConsolePanda } from '../ui/ConsoleControls.jsx';
import { ResultStars, Coin, Bulb, Icon, HomeIcon, MapIcon, PowerIcon } from '../ui/icons.jsx';
import { useSave, completeLevel, spendHint, addHints, tickAdCounter, resetAdCounter, spendPowerup, trackMission, saveDraft, clearDraft, markTaught, markUiTaught } from '../store.js';
import { useT } from '../i18n.js';
import { spendDemoHint } from '../store.js';
import { getLevel, levelCount } from '../game/levels.js';
import { stageOfLevel, indexInStage } from '../game/stages.js';
import { CONSOLE_FINISH } from '../game/consoleTheme.js';
import { startPaths, evaluate, hasIncreasedClueOverflow, applyHint, peekSegment } from '../game/logic.js';
import { boardSignature, freshBoard, restoreDraft, pushBoard, undoBoard, redoBoard } from '../game/boardState.js';
import { timeTargets, timedStars, formatTime } from '../game/timing.js';
import { usePlayTimer } from '../game/usePlayTimer.js';
import { CONTROL_LESSONS, introductionLessons } from '../game/introductions.js';
import { isTutorial, coachFor, tutorialIdleMs, idleCoach } from '../game/tutorial.js';
import { sfx } from '../audio.js';
import { ads } from '../services/ads.js';
import { TUTORIAL_LEVELS, STAGE_SIZE, POWERUPS, TIMER_FIRST_LEVEL, FREEZE_MS, powerAvailable, PEEK_MS, IDLE_HINT_MS } from '../config.js';

export default function Game({ demo = false, onDemoNoHints, onDemoComplete, levelOverride, paused = false, levelNo, startPicks = [], groundSrc, onExit, onNext, onShop, backRef }) {
  const baseLevel = useMemo(() => levelOverride || getLevel(levelNo), [levelNo, levelOverride]);
  const level = baseLevel;
  const save = useSave();
  const t = useT();
  const [ready, setReady] = useState(false);
  const [ground, setGround] = useState(null);
  const restored = useRef(restoreDraft(level, save.drafts?.[levelNo]));
  const [attempt] = useState(() => {
    const previous = save.attempts?.[levelNo] || 0;
    const draft = restored.current;
    return {
      number: draft ? draft.analytics?.number || previous || 1 : previous + 1,
      moves: draft?.analytics?.moves || 0, undos: draft?.analytics?.undos || 0,
      hints: draft?.analytics?.hints ?? draft?.hintsUsed ?? 0,
      ms: draft?.analytics?.ms ?? draft?.elapsedMs ?? 0, since: null,
    };
  });
  const [shortIntro] = useState(() => attempt.number > 1 || !!restored.current || !!save.stars[levelNo]);
  const activeMs = () => attempt.ms + (attempt.since === null ? 0 : performance.now() - attempt.since);
  const snapshot = () => ({ ...attempt, ms: activeMs(), since: null });
  const report = (name, extra) => track(name, {
    level_id: levelNo, stage_id: stageOfLevel(levelNo), difficulty: level.difficulty,
    attempt_no: attempt.number, active_seconds: Math.round(activeMs() / 1000),
    moves_count: attempt.moves, undo_count: attempt.undos, hints_used: attempt.hints, ...extra,
  });
  const rememberAttempt = () => update(s => ({ attempts: { ...s.attempts, [levelNo]: attempt.number } }));
  useEffect(() => {
    rememberAttempt();
    if (restored.current) report('level_resumed', { saved_active_seconds: Math.round(attempt.ms / 1000) });
    else report('level_started', { start_reason: save.stars[levelNo] ? 'replay' : 'new' });
  }, []);
  const [history, setHistory] = useState(() => restored.current || { past: [], present: freshBoard(level), future: [] });
  const historyRef = useRef(history);
  const paths = history.present.paths;
  const notes = history.present.notes;
  const [noteMode, setNoteMode] = useState(false);
  const [lessons] = useState(() => introductionLessons(level, save.uiTaught, save.taught));
  const [lessonIndex, setLessonIndex] = useState(0);
  const lesson = lessons[lessonIndex];
  const lessonOpen = !!lesson;
  const lessonFields = { lesson_id: lesson?.id, step: lessonIndex + 1 };
  useEffect(() => { if (ready && lesson) report('tutorial_step', { ...lessonFields, action: 'shown' }); }, [lesson, ready]);
  const nextLesson = () => {
    sfx.click();
    report('tutorial_step', { ...lessonFields, action: 'completed' });
    if (lesson.power) markTaught(lesson.power); else markUiTaught(lesson.id);
    setLessonIndex(i => i + 1);
  };
  const [powerUsed, setPowerUsed] = useState(() => restored.current?.powerUsed || 0);
  const [peekUntil, setPeekUntil] = useState(0);
  const [peekTrail, setPeekTrail] = useState(null);
  const [noPower, setNoPower] = useState(null);
  // play | run | won | lost | next (the start popup of the next station is up)
  // (opened from the start popup of the levels screen: that popup was already answered, so the level starts right away)
  const [phase, setPhase] = useState('play');
  const [hintsUsed, setHintsUsed] = useState(() => restored.current?.hintsUsed || 0);
  const [mistakes, setMistakes] = useState(() => restored.current?.mistakes || 0);
  const [toast, setToast] = useState('');
  const [stars, setStars] = useState(3);
  const [reward, setReward] = useState({ coins: 0 });
  const [noHints, setNoHints] = useState(false);
  const [askLeave, setAskLeave] = useState(false);
  const [idle, setIdle] = useState(false);
  const pathRef = useRef(paths);
  const toastTimer = useRef();
  const adDue = useRef(false);
  const tutorial = isTutorial(level);
  const railMotion = useRef(0);
  const reactionTimeout = useRef();
  const [railReaction, setRailReaction] = useState(null);
  useEffect(() => () => clearTimeout(reactionTimeout.current), []);

  useEffect(() => {
    const release = holdSprites();
    let active = true;
    Promise.all([loadGroundTexture(groundSrc), loadSprites(), loadLook('train', save.trainSkin), loadLook('rail', save.railSkin)])
      .then(([texture]) => {
        if (!active) return;
        setGround(texture);
        setReady(true);
      });
    return () => {
      active = false;
      release();
    };
  }, []);

  const result = useMemo(() => evaluate(level, paths), [level, paths]);
  const path = paths[0];
  const playing = phase === 'play';
  const targets = useMemo(() => timeTargets(level), [level]);
  const timed = !demo && levelNo >= TIMER_FIRST_LEVEL && !!save.uiTaught.timer;
  const timer = usePlayTimer(timed && ready && !paused && playing && !lessonOpen && !askLeave && !noHints && !noPower, restored.current?.elapsedMs, restored.current?.freezeRemainingMs);
  const pauseReason = paused ? 'overlay' : lessonOpen ? 'lesson' : askLeave ? 'exit_prompt' : noHints || noPower ? 'inventory' : null;
  const wasActive = useRef(false);
  const lastPause = useRef(null);
  useEffect(() => {
    const landscape = window.matchMedia('(orientation: landscape) and (max-height: 600px)');
    const sync = () => {
      const reason = document.hidden ? 'background' : !import.meta.env.DEV && landscape.matches ? 'orientation' : pauseReason;
      if (ready && playing && !reason) {
        firstPlay(levelNo, !!restored.current);
        if (attempt.since === null) attempt.since = performance.now();
        if (lastPause.current) report('game_resumed', { reason: lastPause.current });
        lastPause.current = null;
        wasActive.current = true;
      } else {
        if (attempt.since !== null) { attempt.ms = activeMs(); attempt.since = null; }
        if (playing && wasActive.current && reason && !lastPause.current) {
          lastPause.current = reason;
          report('game_paused', { reason });
        }
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    landscape.addEventListener('change', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      landscape.removeEventListener('change', sync);
    };
  }, [ready, playing, pauseReason]);

  // after a moment without a move the finger shows what to do next (the tutorial coach, or the idle hint of a station)
  useEffect(() => {
    if (!playing) return undefined;
    setIdle(false);
    const timer = setTimeout(() => setIdle(true), tutorial ? tutorialIdleMs(level) : IDLE_HINT_MS);
    return () => clearTimeout(timer);
  }, [tutorial, playing, paths, level]);
  const coach = useMemo(() => (tutorial && playing ? coachFor(level, paths[0], idle) : null), [tutorial, playing, level, paths, idle]);
  const idleHint = useMemo(() => (!tutorial && playing && idle ? idleCoach(level, paths) : null), [tutorial, playing, idle, level, paths]);

  const say = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2200);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const install = useCallback((h, railAction) => {
    const previousPaths = historyRef.current.present.paths;
    const nextPaths = h.present.paths;
    if (nextPaths !== previousPaths) {
      const mistake = railAction && hasIncreasedClueOverflow(level, previousPaths, nextPaths);
      const placed = railAction === 'place' && nextPaths.flat().length > previousPaths.flat().length;

      clearTimeout(reactionTimeout.current);
      if (mistake || placed) {
        setRailReaction({ id: ++railMotion.current, mistake });
        reactionTimeout.current = setTimeout(() => setRailReaction(null), mistake ? 540 : 360);
      } else {
        setRailReaction(null);
      }
    }

    historyRef.current = h;
    pathRef.current = nextPaths;
    setHistory(h);
  }, [level]);
  const commit = useCallback((next, nextNotes = historyRef.current.present.notes) => {
    const previous = historyRef.current;
    const changed = pushBoard(previous, { paths: next, notes: nextNotes });
    if (changed !== previous) attempt.moves++;
    install(changed, 'place');
  }, [install]);
  useEffect(() => {
    if (phase === 'won' || phase === 'next') { clearDraft(levelNo); return; }
    saveDraft(levelNo, { ...history, signature: boardSignature(level), analytics: snapshot(), hintsUsed, mistakes, powerUsed, elapsedMs: timer.read(), freezeRemainingMs: timer.readFreeze() });
  }, [history, hintsUsed, mistakes, powerUsed, phase, levelNo, level, Math.floor(timer.elapsedMs / 1000), Math.ceil(timer.freezeRemainingMs / 1000)]);
  // Flush the final fraction of a second on navigation or app suspension.
  const draftRef = useRef(null);
  draftRef.current = { history, hintsUsed, mistakes, powerUsed, phase, read: timer.read, readFreeze: timer.readFreeze };
  useEffect(() => {
    const flush = () => {
      const d = draftRef.current;
      if (d.phase === 'won' || d.phase === 'next') return;
      saveDraft(levelNo, { ...d.history, signature: boardSignature(level), analytics: snapshot(), hintsUsed: d.hintsUsed, mistakes: d.mistakes, powerUsed: d.powerUsed, elapsedMs: d.read(), freezeRemainingMs: d.readFreeze() });
    };
    const onVisibility = () => { if (document.hidden) flush(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [levelNo, level]);
  const onNote = cell => {
    if (!playing || level.blockSet.has(cell) || paths.flat().includes(cell) || level.fixed.some(f => f.cell === cell)) return;
    const next = {...notes};
    const value = ((next[cell] || 0) + 1) % 3;
    if (value) next[cell] = value; else delete next[cell];
    commit(pathRef.current, next);
  };
  const onPath = useCallback(next => {
    const prev = historyRef.current.present.paths;
    commit(next);
    const count = next.flat().length;
    if (count > prev.flat().length) sfx.lay(count); else sfx.undo();
  }, [commit]);

  // solved -> train runs
  useEffect(() => {
    if (playing && result.solved) {
      setStars(timed ? timedStars(timer.stop(), targets) : 3);
      setPhase('run');
    }
  }, [result.solved, playing, targets]);

  // every train reached its exit but the numbers do not match: a mistake (feedback only; stars depend on active solving time)
  useEffect(() => {
    if (playing && !tutorial && result.reachedExit && !result.solved) {
      sfx.error();
      setMistakes((m) => m + 1);
      say(t('countsOff'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result.reachedExit, result.solved]);

  const completed = useRef(false);
  const onRunDone = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    setPhase('won');
    sfx.win(stageDone);
    const res = completeLevel(levelNo, stars, level.difficulty);
    report('level_completed', { stars, is_first_completion: res.first });
    const count = demo ? 10 : levelCount;
    if (res.first && Object.keys(getState().stars).length === count) {
      report(demo ? 'demo_completed' : 'game_completed', { levels_completed: count, total_stars: totalStars() });
    }
    setReward(res);
    if (demo && levelNo === 10) onDemoComplete?.();
    adDue.current = !demo && tickAdCounter(levelNo);
    if (levelNo > TUTORIAL_LEVELS) {
      trackMission('win');
      trackMission('stars', stars);
      if (stars === 3) trackMission('perfect');
      if (hintsUsed === 0) trackMission('nohint');
      if (mistakes === 0) trackMission('nomistake');
      trackMission('coins', res.coins);
    }
  }, [levelNo, stars, level.difficulty, hintsUsed, mistakes]);

  const undo = () => {
    if (!playing) return;
    sfx.undo();
    if (historyRef.current.past.length) attempt.undos++;
    install(undoBoard(historyRef.current), 'history');
  };
  const redo = () => { if (playing) { sfx.click(); install(redoBoard(historyRef.current), 'history'); } };
  const restart = () => {
    if (!playing) return;
    sfx.click();
    report('level_restarted');
    Object.assign(attempt, { number: attempt.number + 1, moves: 0, hints: 0, undos: 0, ms: 0,
      since: attempt.since === null ? null : performance.now() });
    rememberAttempt();
    report('level_started', { start_reason: 'restart' });
    install({ past: [], present: freshBoard(level), future: [] });
    timer.reset();
  };
  const hint = () => {
    if (!playing) return;
    if (demo && !spendDemoHint()) { onDemoNoHints?.(); return; }
    if (!demo && !tutorial && save.hints <= 0) {
      sfx.error();
      setNoHints(true);
      return;
    }
    sfx.hint();
    if (!demo && !tutorial) {
      spendHint(); // hints are free while learning
      setHintsUsed((n) => n + 1);
    }
    attempt.hints++;
    report('hint_used', { item_id: 'hint', use_context: 'board' });
    commit(applyHint(level, paths));
  };

  // ---- power-ups (lands 4-6)
  const usePower = (id, free = false, context = 'board') => {
    if (!playing || !powerAvailable(id, levelNo, save.taught)) return false;
    if (id === 'freeze') {
      if (!timed || timer.readFreeze() > 0) return false;
      if (!free && !spendPowerup(id)) return setNoPower(id), false;
      report('powerup_used', { item_id: id, use_context: context });
      timer.freeze(FREEZE_MS);
      sfx.hint(); setPowerUsed(n => n + 1); trackMission('powerup');
      return true;
    }
    const trail = peekSegment(level, pathRef.current);
    if (!trail || peekUntil > performance.now()) return false;
    if (!free && !spendPowerup(id)) return setNoPower(id), false;
    report('powerup_used', { item_id: id, use_context: context });
    setPeekTrail(trail);
    setPeekUntil(performance.now() + PEEK_MS);
    sfx.hint();
    setPowerUsed((n) => n + 1);
    trackMission('powerup');
    return true;
  };

  const begin = (picks = []) => {
    sfx.click();
    setPhase('play');
    // boosters chosen in the start popup: spend one of each and apply it right away
    setTimeout(() => {
      for (const id of picks) {
        if (id === 'hint') {
          if (save.hints > 0) {
            spendHint();
            setHintsUsed((n) => n + 1);
            attempt.hints++;
            report('hint_used', { item_id: 'hint', use_context: 'start' });
            commit(applyHint(level, pathRef.current));
          }
        } else {
          pendingPick.current = [...(pendingPick.current || []), id];
        }
      }
      setPickTick((n) => n + 1);
    }, 0);
  };
  const pendingPick = useRef([]);
  const [pickTick, setPickTick] = useState(0);
  useEffect(() => {
    if (!playing || !pendingPick.current.length) return;
    const list = pendingPick.current;
    pendingPick.current = [];
    list.forEach((id) => usePower(id, false, 'start'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickTick, playing]);

  // the start popup was shown on the screen before this one: apply its boosters and begin
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    begin(restored.current ? [] : startPicks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const watchForHint = async () => {
    await ads.rewarded({ placement: 'game', level_id: levelNo, kind: 'hint' }, () => addHints(1));
    setNoHints(false);
  };

  // an ad may follow a finished level (skippable); never blocks the game
  const leaving = useRef(false);
  const finishResult = async (fn, closeModal) => {
    if (leaving.current) return;
    leaving.current = true;
    sfx.click();
    if (adDue.current) {
      adDue.current = false;
      if (await ads.interstitial(levelNo)) resetAdCounter();
    }
    const advance = () => {
      leaving.current = false;
      fn();
    };
    if (closeModal) closeModal(advance);
    else advance();
  };

  // leaving a level in play asks first; the Android back button comes here too
  const goBack = () => {
    if (lessonOpen) return;
    if (playing) setAskLeave(true);
    else if (phase === 'won') finishResult(onExit);
    else onExit();
  };
  if (backRef) backRef.current = goBack;

  const lastLevel = levelNo >= (demo ? 10 : levelCount);
  const stageDone = !demo && indexInStage(levelNo) === STAGE_SIZE;
  const exitLabel = t(demo ? 'backToMap' : 'backToHome');
  const controlLocked = (id) => !save.uiTaught[id];
  const target = lesson?.power ?? (CONTROL_LESSONS.some(control => control.id === lesson?.id) ? lesson.id : 'board');
  const previewsLesson = id => lessonOpen && lessons.some(item => (item.power ?? item.id) === id);
  const controlLesson = id => ({ 'data-lesson-target': id, lessonPreview: previewsLesson(id) });
  const stationTitle = `${t('station')} ${t.n(levelNo)}`;
  const crownArcId = useId();
  const hintCount = demo || !tutorial ? t.n(demo ? save.demoHints : save.hints) : null;

  if (!ready) return <main className="screen game" />;

  return (
    <main className="screen game">
      <header className="game-hud-header" inert={lessonOpen || undefined}>
        <div className="console-crown">
          <h2 aria-label={stationTitle}>
            <svg className={shortIntro ? undefined : 'station-sign-enter'} viewBox="0 0 220 52" aria-hidden="true">
              <defs><path id={crownArcId} d="M12 49 Q110 12 208 49" /></defs>
              <text textAnchor="middle">
                <textPath href={`#${crownArcId}`} startOffset="50%">{stationTitle}</textPath>
              </text>
            </svg>
          </h2>
        </div>
        <div className="game-instruments">
          <ConsoleButton part="exit" className="game-exit" onClick={goBack} aria-label={exitLabel}>
            <img className="console-exit-icon" src={CONSOLE_ART + 'exit-sign.png'} alt="" draggable="false" />
          </ConsoleButton>
          <ConsolePanda elapsedMs={timer.elapsedMs} targets={targets} frozen={timer.freezeRemainingMs > 0} railReaction={railReaction} solved={result.solved} />
          <ConsoleClock elapsedMs={timer.elapsedMs} targets={targets} frozen={timer.freezeRemainingMs > 0} locked={!timed && !previewsLesson('timer')} />
        </div>
      </header>

      <div className="board-wrap" data-lesson-target="board" inert={lessonOpen || undefined}>
        <BoardCanvas
          level={level}
          paths={paths}
          notes={notes}
          noteMode={noteMode}
          onNote={onNote}
          pathRef={pathRef}
          peekUntil={peekUntil}
          peekTrail={peekTrail}
          evalResult={result}
          phase={phase === 'play' || phase === 'run' || phase === 'won' ? phase : 'locked'}
          coach={lessonOpen || noteMode ? null : coach || idleHint}
          skin={save.trainSkin}
          railSkin={save.railSkin}
          ground={ground}
          consoleFinish={CONSOLE_FINISH}
          reserveBottom={tutorial ? 104 : 0}
          onPath={onPath}
          onRunDone={onRunDone}
          interactive={!lessonOpen}
          stationMotion
          introAttempt={pauseReason ? null : attempt.number}
          shortIntro={shortIntro || attempt.number > 1}
        />
        {coach && !lessonOpen && (
          <div className="bubble panda-bubble" key={coach.text}>
            <Panda pose={coach.ghost?.kind === 'back' ? 'lever' : 'point'} skin={save.pandaSkin} size={92} />
            <span>{t(coach.text)}</span>
          </div>
        )}
        {toast && <div className="toast">{toast}</div>}
      </div>

      <footer className="game-hud-actions" aria-label={t('gameTools')} inert={lessonOpen || undefined}>
          <div className="powers">
            {POWERUPS.map((p) => (
              <ConsoleButton key={p.id} part={p.id} className="power" {...controlLesson(p.id)} locked={demo || !powerAvailable(p.id, levelNo, save.taught)} onClick={() => usePower(p.id)} disabled={!playing || (p.id === 'freeze' && timer.freezeRemainingMs > 0)} aria-label={t('pw_' + p.id)}>
                <PowerIcon id={p.id} size={20} />
                <span className="power-title" dir="auto">{t('pw_' + p.id)}</span>
                <i className="badge">{t.n(save.powerups[p.id] || 0)}</i>
              </ConsoleButton>
            ))}
          </div>
        <div className="controls">
          <ConsoleButton part="undo" className="ctl" {...controlLesson('undo')} locked={controlLocked('undo')} onClick={undo} disabled={!playing || !history.past.length} aria-label={t('undo')}>
            <img src={`${UI_ART}undo.png`} width="30" height="30" alt="" draggable="false" />
          </ConsoleButton>
          <ConsoleButton part="redo" className="ctl" {...controlLesson('redo')} locked={controlLocked('redo')} onClick={redo} disabled={!playing || !history.future.length} aria-label={t('redo')}>
            <img src={`${UI_ART}undo.png`} width="30" height="30" style={{ transform: 'scaleX(-1)' }} alt="" draggable="false" />
          </ConsoleButton>
          <ConsoleButton part="notes" className="ctl" {...controlLesson('notes')} locked={controlLocked('notes')} onClick={() => { setNoteMode(v => !v); if (!noteMode) say(t('notesHelp')); }} disabled={!playing} aria-pressed={noteMode} aria-label={t(noteMode ? 'drawRails' : 'notes')}>
            <img src={UI_ART + (noteMode ? 'icon-rails-v1.png' : 'icon-notes-v1.png')} width="30" height="30" alt="" draggable="false" />
          </ConsoleButton>
          <ConsoleButton part="hint" className="ctl" {...controlLesson('hint')} locked={controlLocked('hint')} onClick={hint} disabled={!playing} aria-label={hintCount === null ? t('hint') : `${t('hint')} ${hintCount}`}>
            <Bulb size={30} />
            {hintCount !== null && <i className="badge">{hintCount}</i>}
          </ConsoleButton>
          <ConsoleButton part="restart" className="ctl" {...controlLesson('restart')} locked={controlLocked('restart')} onClick={restart} disabled={!playing} aria-label={t('restart')}>
            <img src={`${UI_ART}restart.png`} width="30" height="30" alt="" draggable="false" />
          </ConsoleButton>
        </div>
      </footer>

      {lessonOpen && <LessonSpotlight key={lesson.id} target={target} title={t(lesson.title)}
        text={t(lesson.id === 'timer' ? 'teachTimerSpotlight' : lesson.text)} onContinue={nextLesson} />}
      {/* ---- level cleared ---- */}
      {phase === 'won' && (
        <Modal title={t(stageDone ? 'stageDone' : 'won')} titleClass="win-title" variant="station-result">
          {(closeModal) => (
            <>
              <ResultStars n={stars} label={`${t.n(stars)} / ${t.n(3)} ★`} />
              {timed && <p className="small">{t('solveTime')}: <b dir="ltr">{t.n(formatTime(timer.elapsedMs))}</b></p>}
              <p className="reward-line big">
                {reward.coins > 0 ? (
                  <>
                    <Coin size={26} /> +{t.n(reward.coins)}
                  </>
                ) : (
                  <span className="small">{t('noNewCoins')}</span>
                )}
              </p>
              {lastLevel && <p className="small">{t(demo ? 'demoFinished' : 'allDone')}</p>}
              {tutorial && levelNo === TUTORIAL_LEVELS && <p className="small">{t('tutDone')}</p>}
              <div className="modal-actions col">
                {!lastLevel && (
                  <button
                    className="btn big yellow"
                    onClick={() =>
                      finishResult(() => {
                        setPhase('next');
                        onNext();
                      }, closeModal)
                    }
                  >
                    {t('next')}
                  </button>
                )}
                <div className="modal-actions">
                  <button
                    className="station-action-icon"
                    aria-label={t('replay')}
                    title={t('replay')}
                    onClick={() =>
                      finishResult(() => {
                        completed.current = false;
                        timer.reset();
                        setHintsUsed(0);
                        setMistakes(0);
                        report('level_restarted');
                        Object.assign(attempt, { number: attempt.number + 1, moves: 0, hints: 0, undos: 0, ms: 0,
                          since: attempt.since === null ? null : performance.now() });
                        rememberAttempt();
                        report('level_started', { start_reason: 'restart' });
                        install({ past: [], present: freshBoard(level), future: [] });
                        setPeekTrail(null);
                        setPeekUntil(0);
                        setPowerUsed(0);
                        setPhase('play');
                      }, closeModal)
                    }
                  >
                    <Icon name="repeat" />
                  </button>
                  <button className="station-action-icon" aria-label={exitLabel} title={exitLabel} onClick={() => finishResult(onExit, closeModal)}>
                    {demo ? <MapIcon /> : <HomeIcon />}
                  </button>
                </div>
              </div>
            </>
          )}
        </Modal>
      )}

      {/* ---- leave the level? ---- */}
      {askLeave && (
        <LeaveStationPopup onStay={() => setAskLeave(false)} onExit={() => {
          report('level_exited');
          onExit();
        }} />
      )}

      {/* ---- no power-up left ---- */}
      {noPower && (
        <Modal pose="lever" title={t('noPowerTitle')} onClose={() => setNoPower(null)}>
          <p className="goal">{t('noPower')}</p>
          <div className="modal-actions col">
            <button className="btn big green" onClick={onShop}>
              {t('shop')}
            </button>
            <button className="btn red" onClick={() => setNoPower(null)}>
              {t('cancel')}
            </button>
          </div>
        </Modal>
      )}

      {/* ---- no hints left ---- */}
      {noHints && (
        <Modal pose="lever" title={t('noHintsTitle')} onClose={() => setNoHints(false)}>
          <p className="goal">{t('noHints')}</p>
          <div className="modal-actions col">
            {ads.rewardedAvailable() && (
              <button className="btn big yellow" onClick={watchForHint}>
                <Icon name="play" /> {t('watchForHint')}
              </button>
            )}
            <button className="btn big green" onClick={onShop}>
              {t('shop')}
            </button>
            <button className="btn red" onClick={() => setNoHints(false)}>
              {t('cancel')}
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
