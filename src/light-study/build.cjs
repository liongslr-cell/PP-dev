// Builds the light study into one self-contained page, the site's landing: ../../index.html.
// Run from this folder: npm install, then npm run build.
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const root = __dirname;
const script = esbuild.buildSync({
  entryPoints: [path.join(root, 'main.js')],
  bundle: true, minify: true, write: false,
  loader: { '.obj': 'text' }, legalComments: 'inline'
}).outputFiles[0].text;
// The still shown while the first samples render (and if WebGL 2 is missing) is inlined.
const poster = fs.readFileSync(path.join(root, 'studio.jpg')).toString('base64');
const page = fs.readFileSync(path.join(root, 'page.html'), 'utf8')
  .replace('POSTER_SRC', 'data:image/jpeg;base64,' + poster)
  .replace('SCRIPT_CONTENT', () => script.replace(/<\/script/gi, '<\/script'));
const out = path.resolve(root, '../../index.html');
fs.writeFileSync(out, page);
console.log('Wrote', path.relative(process.cwd(), out), (page.length / 1024).toFixed(0) + ' KB');
