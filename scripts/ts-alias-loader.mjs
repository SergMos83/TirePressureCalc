import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

/**
 * ESM resolve hook that teaches Node the project's `@/*` path alias.
 *
 * The core modules are plain TypeScript with `@/...` imports (`.clinerules` §2),
 * while Node's built-in test runner resolves real file paths only. This hook maps
 * `@/core/calculator` to `src/core/calculator.ts` (then `.tsx` / `/index.ts`), so
 * `npm test` runs `node --test` directly on the TypeScript sources with no extra
 * dependency (Node ≥ 22 strips the types itself).
 */
const SRC_ROOT = new URL('../src/', import.meta.url)

export function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const basePath = fileURLToPath(new URL(specifier.slice(2), SRC_ROOT))
    for (const candidate of [`${basePath}.ts`, `${basePath}.tsx`, `${basePath}/index.ts`]) {
      if (existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true }
      }
    }
  }
  return nextResolve(specifier, context)
}
