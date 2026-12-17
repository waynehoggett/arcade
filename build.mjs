// Assembles src/ into one self-contained page: dist/index.html.
// Nothing is minified or transformed; styles, fonts and scripts are inlined as they are,
// so the page has no network requests and can be saved and played offline.
//   node build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const src = (...p) => join(root, 'src', ...p);
const read = (...p) => readFileSync(src(...p), 'utf8');

// load order matters: core first, shell last
const scripts = [
  'js/core.js', 'js/input.js', 'js/audio.js', 'js/gfx.js',
  'js/games/lumen-siege.js', 'js/games/deepwatch.js', 'js/games/torrent-run.js',
  'js/shell.js'
];

let css = read('arcade.css').replace(/url\(FONT:([\w-]+)\)/g, (_, name) =>
  'url(data:font/woff2;base64,' + readFileSync(src('fonts', name + '.woff2')).toString('base64') + ')');

const js = scripts.map(f => {
  const code = read(f);
  if (/<\/script/i.test(code)) throw new Error(f + ' contains a closing script tag');
  return '<script data-app>\n/* ' + f + ' */\n' + code + '</script>';
}).join('\n');

const html = read('index.html').replace('/*CSS*/', () => css).replace('<!--JS-->', () => js);
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'index.html'), html);
console.log('dist/index.html', (html.length / 1024).toFixed(0) + ' KB');
