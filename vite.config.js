import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cpSync, readFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Retain the source art and store downloads in public/ for local use, and ship only runtime files.
const NOT_FOR_THE_APP = [
  'choo-choo-pop-assets/_work',
  ...['sky', 'rose', 'lime', 'grape'].flatMap((look) => [`choo-choo-pop-assets/art/track/${look}/curve.png`, `choo-choo-pop-assets/art/track/${look}/stub.png`]),
  'choo-choo-pop-assets/store',
  'choo-choo-pop-assets/resources',
  'preview-en.png',
  'preview-fa.png',
  'panda-locomotive-logo-edited.png',
  'README.txt',
  'asset-manifest.json',
  'version.json',
  'choo-choo-pop-assets/art/bg/sky.png', // the sky is now home-sky.webp
  'choo-choo-pop-assets/art/map/bg', // the app continues directly into the next puzzle
  'choo-choo-pop-assets/art/loading', // legacy designs; BootScreen uses /boot/
  'choo-choo-pop-assets/art/ui/story-narration-frame.png',
  'choo-choo-pop-assets/art/ui/story-speech-bubble.png',
  'choo-choo-pop-assets/art/ui/story-circle-v2.png',
  'choo-choo-pop-assets/art/ui/story-shock-v2.png',
];
function copyRuntimePublicFiles() {
  let publicDir;
  let outDir;
  return {
    name: 'copy-runtime-public-files',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      if (!publicDir) return;
      cpSync(publicDir, outDir, {
        recursive: true,
        filter(source) {
          const path = relative(publicDir, source).split(sep).join('/');
          return !NOT_FOR_THE_APP.some(entry => path === entry || path.startsWith(entry + '/'));
        },
      });
    },
  };
}

// Which store this build is for (VITE_STORE): only that store's code goes in the bundle, see src/services/platform.jsx.
const STORE = process.env.VITE_STORE || 'bazaar';
if (!['bazaar', 'myket', 'debug'].includes(STORE)) throw new Error(`Unknown VITE_STORE: ${STORE}`);

export default defineConfig({
  base: './',
  plugins: [react(), copyRuntimePublicFiles()],
  define: {
    __STORE__: JSON.stringify(STORE),
    __APP_VERSION__: JSON.stringify(process.env.VERSION_NAME || pkg.version),
    __IS_IRANIAN_STORE__: STORE === 'bazaar' || STORE === 'myket',
  },
  resolve: { alias: { '#store-platform': resolve(`src/services/platform.${STORE}.jsx`) } },
  build: { outDir: 'dist', copyPublicDir: false, chunkSizeWarningLimit: 1500 },
});
