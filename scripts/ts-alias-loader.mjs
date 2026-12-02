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
 *
 * Extensionless *relative* imports get the same treatment: the deployed
 * `server/*` modules are bundled by esbuild, which resolves `./feedback` to
 * `./feedback.ts`, and the tests that import them must see the same file.
 */
const SRC_ROOT = new URL('../src/', import.meta.url)

/** Candidate files for one extensionless specifier, in resolution order. */
function candidatesFor(basePath) {
  return [`${basePath}.ts`, `${basePath}.tsx`, `${basePath}/index.ts`]
}

function resolveCandidate(basePath) {
  for (const candidate of candidatesFor(basePath)) {
    if (existsSync(candidate)) {
      return { url: pathToFileURL(candidate).href, shortCircuit: true }
    }
  }
  return null
}

export function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const resolved = resolveCandidate(fileURLToPath(new URL(specifier.slice(2), SRC_ROOT)))
    if (resolved !== null) {
      return resolved
    }
  }

  if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.endsWith('.ts')) {
    const resolved = resolveCandidate(fileURLToPath(new URL(specifier, context.parentURL)))
    if (resolved !== null) {
      return resolved
    }
  }

  return nextResolve(specifier, context)
}
