// Assembles src/ into dist/: index.html (styles, fonts and scripts inlined, nothing minified)
// with the recorded music and effects beside it in dist/audio/.
//   node build.mjs             the page plus its audio folder
//   node build.mjs --offline   also writes dist/afterglow-arcade.html, one file with the audio inside
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const src = (...p) => join(root, 'src', ...p);
const read = (...p) => readFileSync(src(...p), 'utf8');

// load order matters: core first, shell last
const scripts = [
  'js/core.js', 'js/input.js', 'js/audio.js', 'js/gfx.js',
  'js/games/lumen-siege.js', 'js/games/deepwatch.js', 'js/games/torrent-run.js',
  'js/games/sparkrunner.js', 'js/games/redline-dusk.js', 'js/games/emberkeep.js',
  'js/shell.js'
];

let css = read('arcade.css').replace(/url\(FONT:([\w-]+)\)/g, (_, name) =>
  'url(data:font/woff2;base64,' + readFileSync(src('fonts', name + '.woff2')).toString('base64') + ')');

const js = scripts.map(f => {
  const code = read(f);
  if (/<\/script/i.test(code)) throw new Error(f + ' contains a closing script tag');
  return '<script data-app>\n/* ' + f + ' */\n' + code + '</script>';
}).join('\n');

const page = read('index.html').replace('/*CSS*/', () => css);
const html = page.replace('<!--JS-->', () => js);
mkdirSync(join(root, 'dist', 'audio'), { recursive: true });
writeFileSync(join(root, 'dist', 'index.html'), html);
console.log('dist/index.html', (html.length / 1024).toFixed(0) + ' KB');

const tracks = readdirSync(src('audio')).filter(f => f.endsWith('.mp3')).sort();
let bytes = 0;
for (const f of tracks) { copyFileSync(src('audio', f), join(root, 'dist', 'audio', f)); bytes += readFileSync(src('audio', f)).length; }
console.log('dist/audio/', tracks.length + ' files, ' + (bytes / 1048576).toFixed(1) + ' MB');

if (process.argv.includes('--offline')) {
  // the same single file the in-page "Save offline copy" button produces
  const pack = {};
  for (const f of tracks) pack[f.replace(/\.mp3$/, '')] = 'data:audio/mpeg;base64,' + readFileSync(src('audio', f)).toString('base64');
  const boot = '<script>window.AG_OFFLINE = true; window.AG_AUDIO = ' + JSON.stringify(pack) + ';</script>\n';
  const one = page.replace('<!--JS-->', () => boot + js);
  writeFileSync(join(root, 'dist', 'afterglow-arcade.html'), one);
  console.log('dist/afterglow-arcade.html', (one.length / 1048576).toFixed(1) + ' MB');
}
