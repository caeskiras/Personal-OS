import { build } from 'esbuild'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { createHash } from 'node:crypto'
import postcss from 'postcss'
import tailwind from 'tailwindcss'
import config from '../tailwind.config.js'

const mini = process.argv.includes('--mini')
// Both static builds are separate from Next.js. The demo uses fixtures,
// while the Mini App uses a signed Telegram session or local IndexedDB.
const { outputFiles, metafile } = await build({
  metafile: true,
  entryPoints: [mini ? 'mini/app.jsx' : 'demo/preview.jsx'],
  loader: { '.js': 'jsx' },
  write: false, bundle: true, minify: true, jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}',
    'process.env.NEXT_PUBLIC_LOCAL_WORKSPACE': JSON.stringify(String(mini)) },
  plugins: [{
    name: 'local-fixtures',
    setup(builder) {
      if (mini) {
        builder.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: realpathSync('mini/navigation.jsx') }))
        builder.onResolve({ filter: /\/supabase$/ }, () => ({ path: realpathSync('mini/client.js') }))
        return
      }
      builder.onResolve({ filter: /^(next\/navigation|\.\.\/\.\.\/lib\/(store|supabase|db\/.+))$/ },
        () => ({ path: realpathSync('demo/fixtures.js') }))
    },
  }],
})

const source = await readFile('app/globals.css', 'utf8')
const { css } = await postcss([tailwind({
  ...config, content: [...config.content, mini ? './mini/**/*.{js,jsx}' : './demo/preview.jsx'],
})]).process(source.replace(/^@import .*$/m, ''), { from: undefined })

// Keep attribution inside the single-file download even when used offline.
const packages = new Set(['node_modules/tailwindcss'])
for (const [path, { bytesInOutput }] of Object.entries(Object.values(metafile.outputs)[0].inputs)) {
  if (!bytesInOutput) continue
  const dir = path.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0]
  if (dir) packages.add(dir)
  const vendor = path.match(/^.*victory-vendor\/lib-vendor\/[^/]+/)?.[0]
  if (vendor) packages.add(vendor)
}
const notices = [await readFile('LICENSE', 'utf8')]
for (const dir of [...packages].sort()) {
  // The published package omits the top-level Victory license (v37.3.6).
  if (dir === 'node_modules/victory-vendor') {
    notices.push('victory-vendor\n' + await readFile('demo/Victory-LICENSE.txt', 'utf8'))
    continue
  }
  const filename = (await readdir(dir)).find(name => /^licen[cs]e(\.\w+)?$/i.test(name))
  if (!filename) throw new Error('Review missing license in ' + dir)
  notices.push(dir.split('node_modules/').pop() + '\n' + await readFile(dir + '/' + filename, 'utf8'))
}

if (mini) {
  const dir = 'dist/app'
  const version = createHash('sha256').update(outputFiles[0].contents).update(css).digest('hex').slice(0,12)
  await mkdir(dir, { recursive: true })
  const { default: sharp } = await import('sharp')
  await sharp('mini/brand.svg').jpeg({ quality: 94 }).toFile(dir + '/avatar.jpg')
  await sharp('mini/welcome.svg').jpeg({ quality: 94, chromaSubsampling: '4:4:4' }).toFile(dir + '/welcome.jpg')
  const { buildWelcome } = await import('../mini/welcome.mjs')
  await buildWelcome(dir + '/welcome.gif')
  await writeFile(dir + '/licenses.txt', notices.join('\n\n'))
  await writeFile(dir + '/app.js', outputFiles[0].contents)
  await writeFile(dir + '/app.css', css)
  await writeFile(dir + '/index.html', `<!doctype html>
<html lang="ru" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' https://telegram.org/js/telegram-web-app.js; connect-src https://mufkxhjbcmudjfhgofpu.supabase.co/functions/v1/pos-sync; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src blob: data:; base-uri 'none'; form-action 'none'">
<link rel="icon" href="./avatar.jpg">
<title>Personal OS</title>
<link rel="stylesheet" href="./app.css?v=${version}">
<script defer src="./app.js?v=${version}"></script>
</head>
<body><div id="root"></div></body></html>`)
  console.log('Serve dist/app over HTTPS.')
} else {
const html = `<!doctype html>
<html lang="ru" data-theme="dark">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<title>Personal OS · Демо</title>
<style>${css}</style>
<div id="root"></div>
<details class="max-w-6xl mx-auto p-4 text-xs text-text-5">
  <summary class="cursor-pointer">Лицензии · Open source licenses</summary>
  <pre class="whitespace-pre-wrap break-words py-4">${notices.join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</pre>
</details>
<script>${outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script>
</html>`
await mkdir('dist', { recursive: true })
await writeFile('dist/personal-os.html', html)
console.log('Open dist/personal-os.html in your browser.')
}
