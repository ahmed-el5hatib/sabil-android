// Lets the Node test runner import the TypeScript sources directly:
// an import of "./x.js" resolves to "./x.ts" when that is the real file.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export async function resolve(specifier, context, nextResolve) {
  // electron-updater only exists inside Electron; a stub keeps the main-process
  // modules importable from a plain Node test run.
  if (specifier === 'electron-updater') {
    return { url: new URL('./stubs/electron-updater.mjs', import.meta.url).href, shortCircuit: true }
  }
  if (specifier.startsWith('.') && specifier.endsWith('.js') && context.parentURL) {
    const candidate = new URL(specifier.replace(/\.js$/, '.ts'), context.parentURL)
    if (existsSync(fileURLToPath(candidate))) {
      return nextResolve(specifier.replace(/\.js$/, '.ts'), context)
    }
  }
  return nextResolve(specifier, context)
}
