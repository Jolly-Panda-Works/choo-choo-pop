import { createRoot } from 'react-dom/client';
import App from '../App.jsx';
import { loadSounds, setupMusic } from '../audio.js';
import { update } from '../store.js';
import Logotype from '../ui/Logotype.jsx';
import { testProgress, testScenarios } from './scenarios.js';
import '@fontsource-variable/vazirmatn/wght.css';
import '../styles.css';
import './test.css';

const formatNumber = new Intl.NumberFormat('fa-IR');

function TestMenu() {
  return (
    <main className="test-menu">
      <Logotype />
      <h1>نسخهٔ تست بازی</h1>
      <p>یک مرحله انتخاب کن. هر بار که مرحله را دوباره باز کنی، آزمایش از ابتدا شروع می‌شود.</p>
      <nav className="test-scenarios" aria-label="انتخاب مرحلهٔ تست">
        {testScenarios.map(({ id, level, title, description }) => (
          <a href={`?scenario=${id}`} key={id}>
            <strong>{title}</strong>
            <span>مرحلهٔ {formatNumber.format(level)}</span>
            <p>{description}</p>
          </a>
        ))}
      </nav>
      <nav className="test-links" aria-label="نسخه‌های محلی">
        <a href="./">بازی عادی</a>
        <a href="./promo.html">دموی ضبط تبلیغات</a>
      </nav>
    </main>
  );
}

function TestGame({ scenario }) {
  return (
    <div className="test-layout">
      <header className="test-bar">
        <a href="./test.html">فهرست تست</a>
        <span>{scenario.title}</span>
        <a href={`?scenario=${scenario.id}`}>شروع دوباره</a>
      </header>
      <section className="test-game-frame" aria-label="بازی آزمایشی">
        <App initialLevel={scenario.level} />
      </section>
    </div>
  );
}

if (import.meta.env.DEV) {
  const id = new URLSearchParams(location.search).get('scenario');
  const scenario = testScenarios.find((item) => item.id === id);
  const root = createRoot(document.getElementById('root'));
  if (scenario) {
    document.documentElement.classList.add('local-console');
    update(testProgress(scenario));
    loadSounds();
    setupMusic();
    root.render(<TestGame scenario={scenario} />);
  } else {
    root.render(<TestMenu />);
  }
}
