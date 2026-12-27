import { fileURLToPath } from 'node:url'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { defineConfig } from 'vite'

const dep = (name: string): string => fileURLToPath(new URL(`./node_modules/${name}`, import.meta.url))
const coreRoot = fileURLToPath(new URL('../core', import.meta.url))
const pagesSrc = path.join(coreRoot, 'src/shared/content/qcf4/pages')

/**
 * بيانات الصفحات بتتنسخ كملفات JSON جنب التطبيق بدل ما تتحقن في app.js،
 * والتطبيق بيجيبها من الجهاز وقت فتح الصفحة.
 */
const copyQcfPages = () => ({
  name: 'sabil-qcf-pages',
  writeBundle(options: { dir?: string }) {
    const out = path.join(options.dir ?? 'android/app/src/main/assets/www', 'qcf4/pages')
    fs.mkdirSync(out, { recursive: true })
    let n = 0
    for (const file of fs.readdirSync(pagesSrc)) {
      if (!file.endsWith('.json')) continue
      fs.copyFileSync(path.join(pagesSrc, file), path.join(out, file))
      n++
    }
    // حدود كتلة النص لصفحات رأس السورة: جنب الصفحات عشان تتقرأ من الجهاز.
    for (const extra of ['frames.json', 'blocks.json', 'lines.json', 'inkfix.json', 'advance.json']) {
      const f = path.join(path.dirname(pagesSrc), extra)
      if (fs.existsSync(f)) fs.copyFileSync(f, path.join(path.dirname(out), extra))
    }
    console.log(`[qcf4] ${n} صفحة اتنسخت في ${out}`)
  }
})


/**
 * نصوص ترخيص OFL لازم تسافر مع الخطوط نفسها (OFL 1.1 §1)، فبتتنسخ جنبها
 * في حزمة التطبيق بدل ما تفضل في الريبو بس.
 */
const copyFontLicences = () => ({
  name: 'sabil-font-licences',
  writeBundle(options: { dir?: string }) {
    const src = path.join(coreRoot, 'src/renderer/src/assets/fonts')
    const out = path.join(options.dir ?? 'android/app/src/main/assets/www', 'assets')
    fs.mkdirSync(out, { recursive: true })
    let n = 0
    for (const file of fs.readdirSync(src)) {
      if (!file.endsWith('-OFL.txt')) continue
      fs.copyFileSync(path.join(src, file), path.join(out, file))
      n++
    }
    if (n) console.log(`[fonts] ${n} نص ترخيص OFL اتنسخ في ${out}`)
  }
})

/**
 * Classic deferred script output so WebView works cleanly on both the virtual
 * HTTPS origin and any file:// fallback without CORS module errors.
 */
const classicScript = () => ({
  name: 'sabil-classic-script',
  transformIndexHtml: {
    order: 'post' as const,
    handler(html: string): string {
      return html
        .replace(/<script type="module" crossorigin /g, '<script defer ')
        .replace(/ crossorigin><\/script>/g, '></script>')
    }
  }
})

export default defineConfig({
  base: './',
  plugins: [copyFontLicences(), classicScript(), copyQcfPages()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      { find: '@core', replacement: coreRoot },
      // صفحات QCF4 من ملفات منفصلة على أندرويد (الديسكتوب بيفضل على الباندل).
      {
        find: /^\.\.\/lib\/qcf4-pages$/,
        replacement: fileURLToPath(new URL('./src/qcf4-pages-fetch.ts', import.meta.url))
      },
      { find: /^react$/, replacement: dep('react') },
      { find: /^react\/jsx-runtime$/, replacement: dep('react/jsx-runtime') },
      { find: /^react\/jsx-dev-runtime$/, replacement: dep('react/jsx-dev-runtime') },
      { find: /^react-dom$/, replacement: dep('react-dom') },
      { find: /^react-dom\/client$/, replacement: dep('react-dom/client') }
    ]
  },
  build: {
    outDir: 'android/app/src/main/assets/www',
    modulePreload: false,
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'assets/app.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]'
      }
    },
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2048
  }
})
