import { build } from 'vite';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { extname } from 'node:path';
import { createHash } from 'node:crypto';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const mime = { '.mp3': 'audio/mpeg', '.mp4': 'audio/mp4', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const files = {};
for (const name of await readdir('public', { recursive: true })) {
  const kind = mime[extname(name)];
  if (!kind) continue;
  files[name.replaceAll('\\', '/')] =
    'data:' + kind + ';base64,' + (await readFile('public/' + name)).toString('base64');
}
const { output } = await build({
  logLevel: 'warn',
  base: './',
  define: { __ASHEN_BUNDLE__: 'globalThis.ashenBundle' },
  build: { write: false, assetsInlineLimit: 65536, cssCodeSplit: false, modulePreload: false },
});
const js = output.filter((item) => item.type === 'chunk');
if (js.length !== 1 || js[0].imports.length || js[0].dynamicImports.length)
  throw Error('The game must run without module fetches');
const css = output
  .find((item) => item.fileName.endsWith('.css'))
  .source.replace(
    /url\(["']?(?:\.\.\/|\.\/|\/)*(art\/[\w-]+\.webp)["']?\)/g,
    (_, name) => 'url("' + files[name] + '")'
  );
if (/url\(["']?(?!data:)[.\/a-zA-Z0-9]+\//.test(css.replace(/data:[^)]*/g, 'data:')))
  throw Error('Unbundled CSS asset');
const licenses = await Promise.all(
  ['cinzel', 'figtree'].map((font) => readFile('public/licenses/' + font + '.txt', 'utf8'))
);
const shell = (await readFile('index.html', 'utf8')).replace(/<meta property="og:[^>]+>/g, '').replace('./sun.svg', files['sun.svg']);
const script = `<style>${css}</style><script type="text/plain" id="licenses">${licenses.join('\n')}</script>
<script>globalThis.ashenBundle=${JSON.stringify(files)}</script>
<script type="module">${js[0].code.replaceAll('</script', '<\\/script')}</script>`;
const html = shell.replace(/<script type="module".*?<\/script>/, () => script);
const name = `Ashen-Hallow-${version}.html`;
await mkdir('release', { recursive: true });
await writeFile('release/' + name, html);
const hash = createHash('sha256').update(html).digest('hex');
await writeFile('release/SHA256SUMS', hash + '  ' + name + '\n');
console.log(name, Buffer.byteLength(html), 'bytes · SHA256', hash);
