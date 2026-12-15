import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * The mobile build is the same renderer the desktop window shows: the styles,
 * the components and the shared core are imported from ../src, never copied.
 * The output goes straight into the Android shell's assets, so the APK carries
 * the app itself and needs no server.
 *
 * The components live outside this project, so bare `react` cannot be found by
 * walking up from them; it is pointed at this project's copy instead, which is
 * also what keeps one React in the bundle.
 */
const dep = (name: string): string => fileURLToPath(new URL(`./node_modules/${name}`, import.meta.url))

/**
 * The bundle is one classic script, so the tag must not say `type="module"`:
 * a WebView loading file:// treats module scripts as cross-origin and refuses
 * them, which would be a blank first launch.
 */
const classicScript = () => ({
  name: 'sabil-classic-script',
  transformIndexHtml: {
    order: 'post' as const,
    handler(html: string): string {
      // `defer` because a classic script in <head> would run before #root exists.
      return html
        .replace(/<script type="module" crossorigin /g, '<script defer ')
        .replace(/ crossorigin><\/script>/g, '></script>')
    }
  }
})

export default defineConfig({
  base: './',
  plugins: [react(), classicScript()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      { find: /^react$/, replacement: dep('react') },
      { find: /^react\/jsx-runtime$/, replacement: dep('react/jsx-runtime') },
      { find: /^react\/jsx-dev-runtime$/, replacement: dep('react/jsx-dev-runtime') },
      { find: /^react-dom$/, replacement: dep('react-dom') },
      { find: /^react-dom\/client$/, replacement: dep('react-dom/client') }
    ]
  },
  build: {
    outDir: 'android/app/src/main/assets/www',
    // One classic script, not an ES module: a WebView that loads the app from
    // file:// blocks module scripts as cross-origin, and a first launch that
    // shows a blank page is not a build worth shipping.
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
