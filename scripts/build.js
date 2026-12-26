import { build } from 'esbuild';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

// Style sheets are bundled as minified text.
const cssText = {
  name: 'css-text',
  setup(b) {
    b.onLoad({ filter: /src\/style\.css$/ }, async ({ path }) => {
      const out = await build({ entryPoints: [path], minify: true, write: false });
      return { contents: out.outputFiles[0].text.trim(), loader: 'text' };
    });
  },
};
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const banner = { js: `/*! guidetree ${version} | MIT licence | github.com/ragnar-lothbrok/guidetree */` };
const common = { bundle: true, minify: true, target: ['es2022', 'safari16'], charset: 'utf8', plugins: [cssText], banner };
mkdirSync('dist', { recursive: true });
await build({ ...common, entryPoints: ['src/embed.js'], format: 'iife', outfile: 'dist/guidetree.min.js' });
await build({ ...common, entryPoints: ['src/widget-entry.js'], format: 'esm', outfile: 'dist/guidetree.mjs' });
await build({ ...common, entryPoints: ['editor/editor.js'], format: 'iife', outfile: 'dist/editor.min.js' });
for (const f of ['guidetree.min.js', 'guidetree.mjs', 'editor.min.js']) {
  const path = `dist/${f}`;
  console.log(path, statSync(path).size, 'bytes,', gzipSync(readFileSync(path), { level: 9 }).length, 'gzipped');
}
