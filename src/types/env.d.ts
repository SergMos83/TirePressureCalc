/// <reference types="vite/client" />

/**
 * Typed Vite environment variables of the app.
 *
 * The reference above is what makes `import.meta.env` available in *both*
 * TypeScript projects: the app one (`types: ["vite/client"]`) and the test one
 * (`types: ["node"]`, which type-checks `src/core`, `src/types` and the
 * `@/services/*` modules they import).
 *
 * The variables themselves are supplied at build time only: see
 * `server/README.md` for the Stars invoice handler and its URL.
 */
interface ImportMetaEnv {
  /**
   * Base URL of the serverless Stars invoice handler, e.g.
   * `https://tire-stars.<account>.workers.dev`. Optional — without it the
   * support block stays visible but explains that payments are not live yet.
   */
  readonly VITE_STARS_API_URL?: string

  /**
   * Base URL of the VeloGarage analytics backend, e.g.
   * `https://your-service.onrender.com`. Telemetry is skipped entirely when it
   * is missing or empty, so local builds stay offline by default.
   */
  readonly VITE_API_BASE_URL?: string
}
