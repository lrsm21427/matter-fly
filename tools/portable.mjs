// Bundle the same HTML entry as the regular build, without touching its files.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const { output } = await build({
  root,
  configFile: false,
  publicDir: false,
  base: './',
  build: {
    write: false,
    assetsInlineLimit: () => true,
    modulePreload: false,
    cssCodeSplit: false,
    // Keep the on-demand path tracer usable under file://.
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})

const mime = {
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
const publicDir = join(root, 'public')
const assets = Object.create(null)
for (const entry of readdirSync(publicDir, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue
  const file = join(entry.parentPath, entry.name)
  const key = relative(publicDir, file).split(sep).join('/')
  const type = mime[extname(file).toLowerCase()] ?? 'application/octet-stream'
  assets[key] = 'data:' + type + ';base64,' + readFileSync(file, 'base64')
}

// Convert once, so loaders and fetch receive short same-document URLs.
// Removing this script also frees the large base64 text from the DOM.
const bootstrap = `<script>
window.matterAssets = ${JSON.stringify(assets).replaceAll('<', '\\u003c')};
for (const [key, uri] of Object.entries(window.matterAssets)) {
  const type = uri.slice(5, uri.indexOf(';'));
  const data = uri.slice(uri.indexOf(',') + 1);
  let bytes;
  if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(data);
  else {
    const raw = atob(data);
    bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  }
  window.matterAssets[key] = URL.createObjectURL(new Blob([bytes], { type }));
}
document.currentScript.remove();
</script>`

let html = output.find(item => item.fileName === 'index.html').source
for (const item of output) {
  if (item.fileName === 'index.html') continue
  const js = item.type === 'chunk'
  const pattern = js ? /<script\b[^>]*\bsrc="[^"]+"[^>]*>\s*<\/script>/gi
                     : /<link\b[^>]*\bhref="[^"]+"[^>]*>/gi
  const tag = html.match(pattern)?.find(t => t.includes(`"./${item.fileName}"`))
  if (!tag || (!js && !item.fileName.endsWith('.css'))) {
    throw new Error(`Cannot inline ${item.fileName}`)
  }
  // Callback replacement preserves dollar sequences in minified code.
  html = html.replace(tag, () => js
    ? bootstrap + '<script type="module">' + item.code.replace(/<\/script/gi, '<\\/script') + '</script>'
    : '<style>' + item.source.replace(/<\/style/gi, '<\\/style') + '</style>')
}

const destination = join(root, 'dist', 'Matter.html')
mkdirSync(join(root, 'dist'), { recursive: true })
writeFileSync(destination, html)
// The flight entry is also self-contained so either HTML file can be copied alone.
const flight = html.replace('<body>', '<body data-flight>').replace('<title>', '<title>苍蝇驾驶 · ')
writeFileSync(join(root, 'dist', 'Matter-Fly.html'), flight)
console.log(`Wrote ${destination} (${(Buffer.byteLength(html) / 2 ** 20).toFixed(1)} MiB)`)
