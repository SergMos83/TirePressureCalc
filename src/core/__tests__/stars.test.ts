import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  STARS_MAX_AMOUNT,
  STARS_MIN_AMOUNT,
  STARS_REQUEST_TIMEOUT_MS,
  StarsError,
  isStarsConfigured,
  openStarsDonation,
  requestStarsInvoice,
} from '@/services/stars'
import type { StarsErrorCode, StarsFetch, StarsRequestInit, StarsResponse } from '@/types/stars'

/**
 * Unit tests for the Telegram Stars service (`@/services/stars`).
 *
 * Runs on Node's built-in test runner, like the Golden Master suite:
 * `npm test` → `node --import ./scripts/register-ts-tests.mjs --test …`.
 *
 * The invoice request is exercised through its documented seams (`apiUrl`,
 * `fetchImpl`, `timeoutMs`): the Node runtime has no `import.meta.env` and no
 * Telegram client, which is exactly the "not configured" / "outside Telegram"
 * fallback the support block has to survive without a single network call.
 */

const TEST_API_URL = 'https://stars.example.test'
const INVOICE_URL = 'https://t.me/$stars-test-invoice'
/** `initData` of a mini app opened from a real Telegram client. */
const INIT_DATA = 'query_id=test'

function jsonResponse(payload: unknown, status = 200): StarsResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(payload),
  }
}

function matchCode(code: StarsErrorCode): (error: unknown) => boolean {
  return (error: unknown): boolean => {
    assert.ok(error instanceof StarsError, `expected StarsError, got ${String(error)}`)
    assert.equal(error.code, code)
    return true
  }
}

/** Collects every URL a fake `fetch` receives. */
function recordingFetch(payload: unknown): { fetchImpl: StarsFetch; requests: string[] } {
  const requests: string[] = []
  const fetchImpl: StarsFetch = (url) => {
    requests.push(url)
    return Promise.resolve(jsonResponse(payload))
  }
  return { fetchImpl, requests }
}

/**
 * Installs a `Telegram.WebApp` stub on `globalThis` for one test and restores the
 * previous value afterwards, so the "inside Telegram" branches are testable
 * without a real client.
 *
 * The stub is passed as a plain object, so a test can omit `openInvoice` (older
 * clients), omit `initData` (partially initialized webview) or combine
 * `openTelegramLink` with `initData` — exactly the combinations that used to be
 * misreported as `outside_telegram`.
 */
async function withStubTelegram<T>(webApp: unknown, run: () => Promise<T>): Promise<T> {
  const scope = globalThis as unknown as { Telegram?: unknown }
  const previous = scope.Telegram
  scope.Telegram = { WebApp: webApp }

  try {
    return await run()
  } finally {
    scope.Telegram = previous
  }
}

describe('@/services/stars', () => {
  test('a missing VITE_STARS_API_URL throws STARS_NOT_CONFIGURED without a request', async () => {
    // The Node test runner has no Vite env at all, i.e. an unconfigured build.
    assert.equal(isStarsConfigured(), false)

    const { fetchImpl, requests } = recordingFetch({ invoiceUrl: INVOICE_URL })

    await assert.rejects(
      requestStarsInvoice(5, undefined, { fetchImpl }),
      matchCode('STARS_NOT_CONFIGURED'),
    )
    assert.deepEqual(requests, [])
  })

  test('invalid amounts are rejected before any network call', async () => {
    const { fetchImpl, requests } = recordingFetch({ invoiceUrl: INVOICE_URL })

    for (const amountStars of [0, -5, 3000, Number.NaN, 1.5]) {
      await assert.rejects(
        requestStarsInvoice(amountStars, undefined, { apiUrl: TEST_API_URL, fetchImpl }),
        matchCode('STARS_INVALID_AMOUNT'),
      )
    }

    assert.deepEqual(requests, [])
  })

  test('a valid response returns invoiceUrl and posts the amount', async () => {
    const requests: { url: string; init: StarsRequestInit }[] = []
    const fetchImpl: StarsFetch = (url, init) => {
      requests.push({ url, init })
      return Promise.resolve(jsonResponse({ invoiceUrl: ` ${INVOICE_URL} ` }))
    }

    const invoiceUrl = await requestStarsInvoice(29, 'query_id=test', {
      // A trailing slash must not produce `//create-invoice`.
      apiUrl: `${TEST_API_URL}/`,
      fetchImpl,
    })

    assert.equal(invoiceUrl, INVOICE_URL)
    assert.equal(requests.length, 1)

    const request = requests[0]
    assert.equal(request.url, `${TEST_API_URL}/create-invoice`)
    assert.equal(request.init.method, 'POST')
    assert.equal(request.init.headers['Content-Type'], 'application/json')
    assert.deepEqual(JSON.parse(request.init.body), { amount: 29, initData: 'query_id=test' })
    assert.equal(request.init.signal.aborted, false)
  })

  test('the boundaries of the allowed range are accepted', async () => {
    for (const amountStars of [STARS_MIN_AMOUNT, STARS_MAX_AMOUNT]) {
      const invoiceUrl = await requestStarsInvoice(amountStars, undefined, {
        apiUrl: TEST_API_URL,
        fetchImpl: recordingFetch({ invoiceUrl: INVOICE_URL }).fetchImpl,
      })
      assert.equal(invoiceUrl, INVOICE_URL)
    }
  })

  test('HTTP 500 and HTTP 400 throw STARS_SERVER_ERROR', async () => {
    for (const status of [500, 400]) {
      await assert.rejects(
        requestStarsInvoice(26, undefined, {
          apiUrl: TEST_API_URL,
          fetchImpl: () => Promise.resolve(jsonResponse({ ok: false }, status)),
        }),
        matchCode('STARS_SERVER_ERROR'),
      )
    }
  })

  test('an unreachable handler throws STARS_NETWORK_ERROR', async () => {
    await assert.rejects(
      requestStarsInvoice(1, undefined, {
        apiUrl: TEST_API_URL,
        fetchImpl: () => Promise.reject(new Error('offline')),
      }),
      matchCode('STARS_NETWORK_ERROR'),
    )
  })

  test('a hanging handler is aborted after the timeout', async () => {
    const fetchImpl: StarsFetch = (_url, init) =>
      new Promise<StarsResponse>((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')))
      })

    await assert.rejects(
      requestStarsInvoice(26, undefined, { apiUrl: TEST_API_URL, fetchImpl, timeoutMs: 10 }),
      matchCode('STARS_TIMEOUT'),
    )
    assert.equal(STARS_REQUEST_TIMEOUT_MS, 8000)
  })

  test('a response without a usable invoice URL throws STARS_INVALID_RESPONSE', async () => {
    const brokenPayloads: unknown[] = [
      {},
      { invoiceUrl: '' },
      { invoiceUrl: 'http://t.me/$x' },
      'https://t.me/$x',
    ]

    for (const payload of brokenPayloads) {
      await assert.rejects(
        requestStarsInvoice(26, undefined, {
          apiUrl: TEST_API_URL,
          fetchImpl: () => Promise.resolve(jsonResponse(payload)),
        }),
        matchCode('STARS_INVALID_RESPONSE'),
      )
    }

    await assert.rejects(
      requestStarsInvoice(26, undefined, {
        apiUrl: TEST_API_URL,
        fetchImpl: () =>
          Promise.resolve<StarsResponse>({
            ok: true,
            status: 200,
            json: () => Promise.reject(new Error('not json')),
          }),
      }),
      matchCode('STARS_INVALID_RESPONSE'),
    )
  })

  test('outside Telegram the donation stops before the network', async () => {
    const { fetchImpl, requests } = recordingFetch({ invoiceUrl: INVOICE_URL })

    const outcome = await openStarsDonation(26, { apiUrl: TEST_API_URL, fetchImpl })

    assert.equal(outcome, 'outside_telegram')
    assert.deepEqual(requests, [])
  })

  test('inside Telegram a paid invoice resolves to paid', async () => {
    const openedUrls: string[] = []

    const outcome = await withStubTelegram(
      {
        initData: INIT_DATA,
        openInvoice: (invoiceUrl: string, callback?: (status: string) => void) => {
          openedUrls.push(invoiceUrl)
          callback?.('paid')
          return undefined
        },
      },
      () =>
        openStarsDonation(26, {
          apiUrl: TEST_API_URL,
          fetchImpl: recordingFetch({ invoiceUrl: INVOICE_URL }).fetchImpl,
        }),
    )

    assert.equal(outcome, 'paid')
    assert.deepEqual(openedUrls, [INVOICE_URL])
  })

  test('a cancelled invoice resolves to cancelled and an unknown status to failed', async () => {
    for (const [status, expected] of [
      ['cancelled', 'cancelled'],
      ['pending', 'pending'],
      ['something-new', 'failed'],
    ] as const) {
      const outcome = await withStubTelegram(
        {
          initData: INIT_DATA,
          openInvoice: (_invoiceUrl: string, callback?: (status: string) => void) => {
            callback?.(status)
            return undefined
          },
        },
        () =>
          openStarsDonation(29, {
            apiUrl: TEST_API_URL,
            fetchImpl: recordingFetch({ invoiceUrl: INVOICE_URL }).fetchImpl,
          }),
      )
      assert.equal(outcome, expected)
    }
  })

  test('inside Telegram without a backend the outcome is not_configured', async () => {
    const outcome = await withStubTelegram(
      { initData: INIT_DATA, openInvoice: () => undefined },
      () =>
        openStarsDonation(26, {
          fetchImpl: recordingFetch({ invoiceUrl: INVOICE_URL }).fetchImpl,
        }),
    )

    assert.equal(outcome, 'not_configured')
  })

  test('a failing handler inside Telegram resolves to a calm error outcome', async () => {
    const outcome = await withStubTelegram(
      { initData: INIT_DATA, openInvoice: () => undefined },
      () =>
        openStarsDonation(26, {
          apiUrl: TEST_API_URL,
          fetchImpl: () => Promise.resolve(jsonResponse({ ok: false }, 503)),
        }),
    )

    assert.equal(outcome, 'error')
  })

  test('an older client without openInvoice opens the fetched invoice via openTelegramLink', async () => {
    const openedLinks: string[] = []
    const requests: { url: string; init: StarsRequestInit }[] = []
    const fetchImpl: StarsFetch = (url, init) => {
      requests.push({ url, init })
      return Promise.resolve(jsonResponse({ invoiceUrl: INVOICE_URL }))
    }

    const outcome = await withStubTelegram(
      {
        initData: INIT_DATA,
        // No `openInvoice`: exactly the client that used to be reported as
        // `outside_telegram`.
        openTelegramLink: (url: string) => {
          openedLinks.push(url)
          return Promise.resolve()
        },
      },
      () => openStarsDonation(26, { apiUrl: TEST_API_URL, fetchImpl }),
    )

    assert.equal(outcome, 'pending')
    assert.deepEqual(openedLinks, [INVOICE_URL])
    assert.equal(requests.length, 1)
    assert.equal(requests[0].url, `${TEST_API_URL}/create-invoice`)
    assert.deepEqual(JSON.parse(requests[0].init.body), { amount: 26, initData: INIT_DATA })
  })

  test('openInvoice missing without initData is still outside Telegram', async () => {
    const { fetchImpl, requests } = recordingFetch({ invoiceUrl: INVOICE_URL })

    // A `Telegram.WebApp` object with no payment API and no `initData` is a
    // stale stub of a plain browser session.
    const outcome = await withStubTelegram({}, () =>
      openStarsDonation(26, { apiUrl: TEST_API_URL, fetchImpl }),
    )

    assert.equal(outcome, 'outside_telegram')
    assert.deepEqual(requests, [])
  })

  test('no payment API at all inside Telegram reports unsupported_client, not outside_telegram', async () => {
    const { fetchImpl, requests } = recordingFetch({ invoiceUrl: INVOICE_URL })

    const outcome = await withStubTelegram({ initData: INIT_DATA }, () =>
      openStarsDonation(26, { apiUrl: TEST_API_URL, fetchImpl }),
    )

    assert.equal(outcome, 'unsupported_client')
    // Nothing can open the invoice, so no invoice is requested at all.
    assert.deepEqual(requests, [])
  })

  test('a throwing openTelegramLink resolves to failed', async () => {
    const outcome = await withStubTelegram(
      {
        initData: INIT_DATA,
        openTelegramLink: () => {
          throw new Error('not supported')
        },
      },
      () =>
        openStarsDonation(26, {
          apiUrl: TEST_API_URL,
          fetchImpl: recordingFetch({ invoiceUrl: INVOICE_URL }).fetchImpl,
        }),
    )

    assert.equal(outcome, 'failed')
  })

  test('an asynchronously rejected openTelegramLink still resolves to pending', async () => {
    const outcome = await withStubTelegram(
      {
        initData: INIT_DATA,
        openTelegramLink: () => Promise.reject(new Error('not supported')),
      },
      () =>
        openStarsDonation(26, {
          apiUrl: TEST_API_URL,
          fetchImpl: recordingFetch({ invoiceUrl: INVOICE_URL }).fetchImpl,
        }),
    )

    // The link was handed over; the rejection must not surface as an error.
    assert.equal(outcome, 'pending')
  })
})
