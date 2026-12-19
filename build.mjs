// Assembles src/ into dist/: index.html (styles, fonts and scripts inlined, nothing minified)
// with the recorded music and effects beside it in dist/audio/.
//   node build.mjs             the page, its audio folder, and the hosted-site files (manifest, icons, sw.js)
//   node build.mjs --offline   also writes dist/afterglow-arcade.html, one file with the audio inside
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const src = (...p) => join(root, 'src', ...p);
const read = (...p) => readFileSync(src(...p), 'utf8');

// load order matters: core first, shell last. Games appear in the arcade in this order.
const scripts = [
  'js/core.js', 'js/input.js', 'js/audio.js', 'js/gfx.js', 'js/gl3d.js',
  'js/games/lumen-siege.js', 'js/games/deepwatch.js', 'js/games/torrent-run.js',
  'js/games/sparkrunner.js', 'js/games/redline-dusk.js', 'js/games/emberkeep.js',
  'js/games/comet-lancer.js', 'js/games/prism-drop.js',
  'js/games/brinebound.js', 'js/games/apex-drift.js', 'js/games/skyline-dash.js',
  'js/games/halcyon-rift.js', 'js/games/vesper-patrol.js', 'js/games/quokka-trail.js', 'js/games/farstar.js',
  'js/games/beatline.js', 'js/games/pocket-brigades.js',
  'js/games/grove-wardens.js', 'js/games/magma-lift.js',
  'js/shell.js'
].filter(f => existsSync(src(f)));

let css = read('arcade.css').replace(/url\(FONT:([\w-]+)\)/g, (_, name) =>
  'url(data:font/woff2;base64,' + readFileSync(src('fonts', name + '.woff2')).toString('base64') + ')');

const js = scripts.map(f => {
  const code = read(f);
  if (/<\/script/i.test(code)) throw new Error(f + ' contains a closing script tag');
  return '<script data-app>\n/* ' + f + ' */\n' + code + '</script>';
}).join('\n');

let page = read('index.html').replace('/*CSS*/', () => css);
mkdirSync(join(root, 'dist', 'audio'), { recursive: true });

const tracks = readdirSync(src('audio')).filter(f => f.endsWith('.mp3')).sort();
let bytes = 0;
for (const f of tracks) { copyFileSync(src('audio', f), join(root, 'dist', 'audio', f)); bytes += readFileSync(src('audio', f)).length; }
console.log('dist/audio/', tracks.length + ' files, ' + (bytes / 1048576).toFixed(1) + ' MB');

// hosted site: app manifest, icons, and a service worker that saves every file for offline play
const icons = readdirSync(src('site', 'icons')).filter(f => f.endsWith('.png')).sort();
mkdirSync(join(root, 'dist', 'icons'), { recursive: true });
for (const f of icons) copyFileSync(src('site', 'icons', f), join(root, 'dist', 'icons', f));
copyFileSync(src('site', 'manifest.webmanifest'), join(root, 'dist', 'manifest.webmanifest'));
const files = ['./', 'manifest.webmanifest', ...icons.map(f => 'icons/' + f), ...tracks.map(f => 'audio/' + f)];
const hash = createHash('sha256').update(page).update(js).update(read('site', 'sw.js')).update(read('site', 'manifest.webmanifest'));
for (const f of tracks) hash.update(readFileSync(src('audio', f)));
for (const f of icons) hash.update(readFileSync(src('site', 'icons', f)));
const version = hash.digest('hex').slice(0, 12);
// the page carries its build id, so Reload can tell whether the site has anything newer
page = page.replace('__BUILD__', version);
const html = page.replace('<!--JS-->', () => js);
writeFileSync(join(root, 'dist', 'index.html'), html);
console.log('dist/index.html', (html.length / 1024).toFixed(0) + ' KB');
writeFileSync(join(root, 'dist', 'sw.js'), read('site', 'sw.js').replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files)));
console.log('dist/sw.js', 'version ' + version + ', ' + files.length + ' files saved for offline');

if (process.argv.includes('--offline')) {
  // the same single file the in-page "Save offline copy" button produces
  const pack = {};
  for (const f of tracks) pack[f.replace(/\.mp3$/, '')] = 'data:audio/mpeg;base64,' + readFileSync(src('audio', f)).toString('base64');
  const boot = '<script>window.AG_OFFLINE = true; window.AG_AUDIO = ' + JSON.stringify(pack) + ';</script>\n';
  const one = page.replace('<!--JS-->', () => boot + js);
  writeFileSync(join(root, 'dist', 'afterglow-arcade.html'), one);
  console.log('dist/afterglow-arcade.html', (one.length / 1048576).toFixed(1) + ' MB');
}
