import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const dep = (name: string): string => fileURLToPath(new URL(`./node_modules/${name}`, import.meta.url))
const coreRoot = fileURLToPath(new URL('../core', import.meta.url))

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
  plugins: [classicScript()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      { find: '@core', replacement: coreRoot },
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
