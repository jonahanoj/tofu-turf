// Bundles everything into one double-clickable file: TofuTurf.html
import * as esbuild from 'esbuild';
import fs from 'node:fs';

// Public address of the room server, e.g. https://tofu-turf.onrender.com (see server-url.txt).
const SERVER = (process.env.SERVER_URL ?? (fs.existsSync('server-url.txt') ? fs.readFileSync('server-url.txt', 'utf8') : '')).trim().replace(/\/+$/, '');
if (SERVER && !/^https?:\/\/[^\s/]+$/.test(SERVER)) throw new Error('server-url.txt should hold just an address like https://tofu-turf.onrender.com');
const OUT = process.env.OUT || 'TofuTurf.html';

const inline = {
  name: 'inline-html',
  setup(b) {
    b.onEnd((r) => {
      if (r.errors.length) return;
      const js = r.outputFiles.find((f) => f.path.endsWith('.js')).text.replaceAll('</script', '<\\/script');
      const css = r.outputFiles.find((f) => f.path.endsWith('.css')).text;
      const html = fs.readFileSync('src/index.html', 'utf8')
        .replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
      fs.writeFileSync(OUT, html);
      console.log(`TofuTurf.html  ${(html.length / 1024).toFixed(0)} KB`);
    });
  },
};
const opts = {
  entryPoints: ['src/main.js'], bundle: true, minify: !process.argv.includes('--raw'), write: false, outdir: 'out',
  format: 'iife', target: 'es2022', loader: { '.woff2': 'dataurl' }, plugins: [inline], define: { __SERVER__: JSON.stringify(SERVER) },
};
if (process.argv.includes('--watch')) await (await esbuild.context(opts)).watch();
else await esbuild.build(opts);
