import { register } from 'node:module'

/**
 * Entry used by `npm test` (`node --import ./scripts/register-ts-tests.mjs`).
 *
 * Registers the `@/*` alias hook for the test runner and for the worker
 * processes it spawns, so the Golden Master suite can import `@/core/*` exactly
 * like the app does.
 */
register('./ts-alias-loader.mjs', import.meta.url)
