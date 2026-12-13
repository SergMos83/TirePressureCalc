import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import {
  ADMIN_REPLY_HINT,
  DEFAULT_WEB_APP_URL,
  FEEDBACK_DELIVERY_FAILED_TEXT,
  FEEDBACK_PROMPT_PLACEHOLDER,
  FEEDBACK_PROMPT_TEXT,
  FEEDBACK_REPLY_CONFIRM_TEXT,
  FEEDBACK_REPLY_PREFIX,
  FEEDBACK_THANKS_TEXT,
  START_FEEDBACK_CALLBACK,
  handleFeedbackUpdate,
} from '../../../server/feedback.ts'
import type { FeedbackEnv, TelegramApiCaller } from '../../../server/feedback.ts'
import { handleStarsRequest } from '../../../server/stars-worker.ts'

/**
 * Tests for the feedback webhook flow (`server/feedback.ts`) and for the
 * Telegram Stars webhook it was grafted onto (`server/stars-worker.ts`).
 *
 * The flow is pure orchestration behind a `TelegramApiCaller`, so the whole
 * conversation is asserted on a recording fake — no network. The worker tests
 * only swap `globalThis.fetch`, which is where the Bot API transport ends.
 */

const USER_ID = 424242
const ADMIN_CHAT_ID = '777001'
const BOT_TOKEN = 'test-bot-token'

const ENV: FeedbackEnv = { ADMIN_CHAT_ID }

interface ApiCall {
  readonly method: string
  readonly payload: Record<string, unknown>
}

interface RecordingApi {
  readonly callApi: TelegramApiCaller
  readonly calls: ApiCall[]
}

/** Fake transport: records every call and answers `ok` (or `false` for failures). */
function recordingApi(ok = true): RecordingApi {
  const calls: ApiCall[] = []
  const callApi: TelegramApiCaller = (method, payload) => {
    calls.push({ method, payload })
    return Promise.resolve(ok)
  }
  return { callApi, calls }
}

/**
 * Captures `console.warn` for one test: a rejected `ADMIN_CHAT_ID` has to be
 * reported in the worker log, and the assertion needs to see that line.
 */
function withConsoleWarn<T>(run: () => Promise<T>): {
  readonly result: Promise<T>
  readonly messages: string[]
} {
  const messages: string[] = []
  const original = console.warn
  console.warn = (...args: unknown[]): void => {
    messages.push(args.map((arg) => String(arg)).join(' '))
  }
  const result = run().finally(() => {
    console.warn = original
  })
  return { result, messages }
}

function botUser(id: number, username?: string, languageCode = 'ru'): Record<string, unknown> {
  return {
    id,
    first_name: 'Сергей',
    last_name: 'М',
    ...(username === undefined ? {} : { username }),
    language_code: languageCode,
  }
}

function messageUpdate(
  text: string,
  extra: Record<string, unknown> = {},
  from: Record<string, unknown> = botUser(USER_ID, 'sergm'),
): unknown {
  // In a private chat the chat id is the user id — that is what the flow compares
  // against ADMIN_CHAT_ID, so the fake has to keep them consistent.
  const chatId = typeof from.id === 'number' ? from.id : USER_ID
  return {
    update_id: 1,
    message: {
      message_id: 10,
      date: 0,
      chat: { id: chatId, type: 'private' },
      from,
      text,
      ...extra,
    },
  }
}

function callbackUpdate(data: string): unknown {
  return {
    update_id: 2,
    callback_query: {
      id: 'cb-1',
      data,
      from: botUser(USER_ID, 'sergm'),
      message: {
        message_id: 11,
        date: 0,
        chat: { id: USER_ID, type: 'private' },
        from: botUser(USER_ID, 'sergm'),
        text: '👋 Привет!',
      },
    },
  }
}

/** Payload of the first call to `method`. */
function firstCall(calls: readonly ApiCall[], method: string): Record<string, unknown> {
  const call = calls.find((candidate) => candidate.method === method)
  assert.ok(call !== undefined, `expected a ${method} call`)
  return call.payload
}

function methodNames(calls: readonly ApiCall[]): string[] {
  return calls.map((call) => call.method)
}

describe('feedback flow — entry points', () => {
  test('/start sends the welcome keyboard with the mini app and the feedback button', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(messageUpdate('/start'), ENV, callApi)

    assert.equal(outcome, 'start')
    assert.deepEqual(methodNames(calls), ['sendMessage'])

    const payload = firstCall(calls, 'sendMessage')
    assert.equal(payload.chat_id, USER_ID)
    const keyboard = payload.reply_markup as { inline_keyboard: unknown[][] }
    const [row] = keyboard.inline_keyboard
    assert.equal(row.length, 2)
    assert.deepEqual(row[0], {
      text: '🧮 Открыть калькулятор',
      web_app: { url: DEFAULT_WEB_APP_URL },
    })
    assert.deepEqual(row[1], {
      text: '🛠 Сообщить о баге / Идея',
      callback_data: START_FEEDBACK_CALLBACK,
    })
  })

  test('/start feedback and /feedback both answer with the force-reply prompt', async () => {
    for (const command of ['/start feedback', '/feedback', '/feedback@BikeTPCbot']) {
      const { callApi, calls } = recordingApi()

      const outcome = await handleFeedbackUpdate(messageUpdate(command), ENV, callApi)

      assert.equal(outcome, 'feedback_prompt', command)
      assert.deepEqual(methodNames(calls), ['sendMessage'])

      const payload = firstCall(calls, 'sendMessage')
      assert.equal(payload.chat_id, USER_ID)
      assert.equal(payload.text, FEEDBACK_PROMPT_TEXT)
      assert.deepEqual(payload.reply_markup, {
        force_reply: true,
        selective: true,
        input_field_placeholder: FEEDBACK_PROMPT_PLACEHOLDER,
      })
    }
  })

  test('the start_feedback button is answered and then prompts for the report', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      callbackUpdate(START_FEEDBACK_CALLBACK),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'feedback_prompt')
    assert.deepEqual(methodNames(calls), ['answerCallbackQuery', 'sendMessage'])
    assert.equal(firstCall(calls, 'answerCallbackQuery').callback_query_id, 'cb-1')
    assert.equal(firstCall(calls, 'sendMessage').text, FEEDBACK_PROMPT_TEXT)
  })

  test('unrelated callback data and unknown commands stay untouched', async () => {
    for (const update of [callbackUpdate('donate'), messageUpdate('/help'), messageUpdate('/')]) {
      const { callApi, calls } = recordingApi()

      const outcome = await handleFeedbackUpdate(update, ENV, callApi)

      assert.equal(outcome, 'ignored')
      assert.deepEqual(calls, [])
    }
  })
})

describe('feedback flow — forwarding to the developer', () => {
  test('a plain message is copied to ADMIN_CHAT_ID and acknowledged to the user', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate('Калькулятор занижает давление на 29"'),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'feedback_forwarded')
    assert.deepEqual(methodNames(calls), ['sendMessage', 'copyMessage', 'sendMessage'])

    const header = String(firstCall(calls, 'sendMessage').text)
    assert.equal(
      header,
      '📩 Новое обращение [UID:424242 LANG:ru] от Сергей М (@sergm):' + `\n\n${ADMIN_REPLY_HINT}`,
    )
    assert.match(header, /\[UID:(\d+) LANG:ru\]/)
    // The hint tells the developer how to answer, and it must not shadow the id.
    assert.ok(header.includes(ADMIN_REPLY_HINT), 'the header explains the Reply gesture')
    assert.ok(header.includes('[UID:...]'), 'the hint names the token it needs')
    assert.equal(firstCall(calls, 'sendMessage').chat_id, ADMIN_CHAT_ID)

    const copy = firstCall(calls, 'copyMessage')
    assert.equal(copy.chat_id, ADMIN_CHAT_ID)
    assert.equal(copy.from_chat_id, USER_ID)
    assert.equal(copy.message_id, 10)

    const thanks = calls[2]
    assert.equal(thanks.method, 'sendMessage')
    assert.equal(thanks.payload.chat_id, USER_ID)
    assert.equal(thanks.payload.text, FEEDBACK_THANKS_TEXT)
  })

  test('a screenshot is forwarded with its caption and an anonymous user is labelled', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate('', { photo: [{ file_id: 'photo-1' }], caption: 'Вот баг' }, botUser(USER_ID)),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'feedback_forwarded')
    assert.equal(
      firstCall(calls, 'sendMessage').text,
      '📩 Новое обращение [UID:424242 LANG:ru] от Сергей М (@без_username):' +
        `\n\n${ADMIN_REPLY_HINT}`,
    )
    assert.equal(firstCall(calls, 'copyMessage').message_id, 10)
  })

  test('a payment receipt is not feedback and produces no Bot API call', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate('', {
        successful_payment: { currency: 'XTR', total_amount: 26, telegram_payment_charge_id: 'x' },
      }),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'ignored')
    assert.deepEqual(calls, [])
  })

  test('a failing transport reports the calm failure line and never throws', async () => {
    const { callApi, calls } = recordingApi(false)

    const outcome = await handleFeedbackUpdate(messageUpdate('Не работает'), ENV, callApi)

    assert.equal(outcome, 'feedback_failed')
    assert.equal(calls[calls.length - 1].payload.text, FEEDBACK_DELIVERY_FAILED_TEXT)
  })

  test('a service message without content stays silent even without ADMIN_CHAT_ID', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate('', {
        successful_payment: { currency: 'XTR', total_amount: 26, telegram_payment_charge_id: 'x' },
      }),
      {},
      callApi,
    )

    assert.equal(outcome, 'ignored')
    assert.deepEqual(calls, [])
  })

  test('without ADMIN_CHAT_ID the report is answered with the failure line, not dropped', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(messageUpdate('Есть идея'), {}, callApi)

    assert.equal(outcome, 'feedback_failed')
    assert.deepEqual(methodNames(calls), ['sendMessage'])
    assert.equal(firstCall(calls, 'sendMessage').chat_id, USER_ID)
    assert.equal(firstCall(calls, 'sendMessage').text, FEEDBACK_DELIVERY_FAILED_TEXT)

    // The entry points behave the same way: no composer in front of a dead flow.
    for (const entry of ['/feedback', '/start feedback']) {
      const prompt = recordingApi()
      assert.equal(await handleFeedbackUpdate(messageUpdate(entry), {}, prompt.callApi), 'feedback_failed')
      assert.equal(firstCall(prompt.calls, 'sendMessage').text, FEEDBACK_DELIVERY_FAILED_TEXT)
    }

    const button = recordingApi()
    assert.equal(
      await handleFeedbackUpdate(callbackUpdate(START_FEEDBACK_CALLBACK), {}, button.callApi),
      'feedback_failed',
    )
    assert.deepEqual(methodNames(button.calls), ['answerCallbackQuery', 'sendMessage'])
    assert.equal(firstCall(button.calls, 'sendMessage').text, FEEDBACK_DELIVERY_FAILED_TEXT)

    const start = recordingApi()
    assert.equal(await handleFeedbackUpdate(messageUpdate('/start'), {}, start.callApi), 'start')
    assert.deepEqual(methodNames(start.calls), ['sendMessage'])
  })

  test('a non-numeric or group ADMIN_CHAT_ID is rejected with a warning', async () => {
    for (const invalidId of ['not-a-number', '-1001779001234', '1 2', '+7999']) {
      const { callApi, calls } = recordingApi()
      const warnings = withConsoleWarn(() =>
        handleFeedbackUpdate(messageUpdate('Есть идея'), { ADMIN_CHAT_ID: invalidId }, callApi),
      )

      const outcome = await warnings.result

      assert.equal(outcome, 'feedback_failed', invalidId)
      assert.equal(warnings.messages.length, 1, `${invalidId}: exactly one warning`)
      assert.match(warnings.messages[0], /positive numeric user id/)
      assert.deepEqual(methodNames(calls), ['sendMessage'])
      assert.equal(firstCall(calls, 'sendMessage').text, FEEDBACK_DELIVERY_FAILED_TEXT)
    }
  })

  test('the developer’s own messages are never forwarded to the developer', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate('заметка себе', {}, botUser(Number(ADMIN_CHAT_ID), 'sergm')),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'ignored')
    assert.deepEqual(calls, [])
  })

  test('a text reply is delivered behind a separate developer header', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate(
        'Спасибо, поправим в следующем релизе!',
        {
          reply_to_message: {
            message_id: 12,
            date: 0,
            chat: { id: Number(ADMIN_CHAT_ID), type: 'private' },
            text: '📩 Новое обращение [UID:424242 LANG:ru] от Сергей М (@sergm):',
          },
        },
        botUser(Number(ADMIN_CHAT_ID)),
      ),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'feedback_reply')
    assert.deepEqual(methodNames(calls), ['sendMessage', 'copyMessage', 'sendMessage'])

    assert.equal(calls[0].payload.chat_id, USER_ID)
    assert.equal(calls[0].payload.text, FEEDBACK_REPLY_PREFIX.trimEnd())

    assert.equal(calls[1].payload.chat_id, USER_ID)
    assert.equal(calls[1].payload.from_chat_id, Number(ADMIN_CHAT_ID))
    assert.equal(calls[1].payload.message_id, 10)

    assert.equal(calls[2].payload.chat_id, ADMIN_CHAT_ID)
    assert.equal(calls[2].payload.text, FEEDBACK_REPLY_CONFIRM_TEXT)
  })

  test('a screenshot without a caption is copied back as the answer', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate(
        '',
        {
          photo: [{ file_id: 'photo-9', width: 1080, height: 1920 }],
          reply_to_message: {
            message_id: 12,
            date: 0,
            chat: { id: Number(ADMIN_CHAT_ID), type: 'private' },
            text: '📩 Новое обращение [UID:424242 LANG:ru] от Сергей М (@sergm):',
          },
        },
        botUser(Number(ADMIN_CHAT_ID)),
      ),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'feedback_reply')
    assert.deepEqual(methodNames(calls), ['sendMessage', 'copyMessage', 'sendMessage'])

    // The header alone is the user-facing line; the screenshot itself is copied
    // over, so a media answer reaches the rider exactly like a text one.
    assert.equal(calls[0].payload.chat_id, USER_ID)
    assert.equal(calls[0].payload.text, FEEDBACK_REPLY_PREFIX.trimEnd())
    assert.equal(calls[1].payload.chat_id, USER_ID)
    assert.equal(calls[1].payload.from_chat_id, Number(ADMIN_CHAT_ID))
    assert.equal(calls[1].payload.message_id, 10)
    assert.equal(calls[2].payload.text, FEEDBACK_REPLY_CONFIRM_TEXT)
  })

  test('a contentless reply is not an answer and produces no Bot API call', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate(
        '   ',
        {
          reply_to_message: {
            message_id: 12,
            date: 0,
            chat: { id: Number(ADMIN_CHAT_ID), type: 'private' },
            text: '📩 Новое обращение [UID:424242 LANG:ru] от Сергей М (@sergm):',
          },
        },
        botUser(Number(ADMIN_CHAT_ID)),
      ),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'ignored')
    assert.deepEqual(calls, [])
  })

  test('a reply without a [UID:] header is not a developer answer', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate(
        'ок',
        {
          reply_to_message: {
            message_id: 12,
            date: 0,
            chat: { id: Number(ADMIN_CHAT_ID), type: 'private' },
            text: 'просто сообщение',
          },
        },
        botUser(Number(ADMIN_CHAT_ID)),
      ),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'ignored')
    assert.deepEqual(calls, [])
  })
})

describe('feedback flow — localized answers', () => {
  test('/start answers a German rider in German and keeps the keyboard intact', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate('/start', {}, botUser(USER_ID, 'sergm', 'de-AT')),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'start')
    const payload = firstCall(calls, 'sendMessage')
    assert.ok(String(payload.text).startsWith('👋 Hallo!'), String(payload.text))
    const keyboard = payload.reply_markup as { inline_keyboard: unknown[][] }
    assert.deepEqual(keyboard.inline_keyboard[0][0], {
      text: '🧮 Rechner öffnen',
      web_app: { url: DEFAULT_WEB_APP_URL },
    })
    assert.deepEqual(keyboard.inline_keyboard[0][1], {
      text: '🛠 Fehler / Idee melden',
      callback_data: START_FEEDBACK_CALLBACK,
    })
  })

  test('/feedback prompts in the script of a zh-hans profile', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate('/feedback', {}, botUser(USER_ID, 'sergm', 'zh-hans')),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'feedback_prompt')
    const payload = firstCall(calls, 'sendMessage')
    assert.equal(
      payload.text,
      '🛠 请在一条消息中写下你的反馈、Bug 报告或想法（可以附上截图）。我会直接转给开发者。',
    )
    const markup = payload.reply_markup as { input_field_placeholder: string }
    assert.equal(markup.input_field_placeholder, '描述 Bug 或想法...')
  })

  test('an unknown language falls back to English while the admin header stays Russian', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate('App crashes on save', {}, botUser(USER_ID, 'sergm', 'xx-YY')),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'feedback_forwarded')
    assert.equal(
      firstCall(calls, 'sendMessage').text,
      '📩 Новое обращение [UID:424242 LANG:en] от Сергей М (@sergm):' +
        `\n\n${ADMIN_REPLY_HINT}`,
    )
    assert.equal(
      calls[2].payload.text,
      '✅ Thanks! Your message has been sent to the developer.',
    )
  })

  test('a developer answer to a German report greets the rider in German', async () => {
    const { callApi, calls } = recordingApi()

    const outcome = await handleFeedbackUpdate(
      messageUpdate(
        'Wir schauen es uns an!',
        {
          reply_to_message: {
            message_id: 12,
            date: 0,
            chat: { id: Number(ADMIN_CHAT_ID), type: 'private' },
            text: '📩 Новое обращение [UID:424242 LANG:de] от Сергей М (@sergm):',
          },
        },
        botUser(Number(ADMIN_CHAT_ID)),
      ),
      ENV,
      callApi,
    )

    assert.equal(outcome, 'feedback_reply')
    assert.equal(calls[0].payload.chat_id, USER_ID)
    assert.equal(calls[0].payload.text, '💬 Antwort des Entwicklers:')
  })
})

interface BotApiCall {
  readonly method: string
  readonly payload: Record<string, unknown>
}

interface FetchScope {
  fetch: (input: string, init?: { readonly body?: unknown }) => Promise<Response>
}

function webhookRequest(body: unknown): Request {
  return new Request('https://tire-pressure-calc.vercel.app/api/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/**
 * Swaps `globalThis.fetch` for one test (the only network seam of
 * `server/stars-worker.ts`) and records every Bot API call it sees.
 */
async function withBotApiStub<T>(
  respond: (method: string) => unknown,
  run: () => Promise<T>,
): Promise<{ calls: BotApiCall[]; result: T }> {
  const scope = globalThis as unknown as FetchScope
  const original = scope.fetch
  const calls: BotApiCall[] = []

  scope.fetch = (input, init) => {
    const method = input.slice(input.lastIndexOf('/') + 1)
    const rawBody = typeof init?.body === 'string' ? init.body : '{}'
    calls.push({ method, payload: JSON.parse(rawBody) as Record<string, unknown> })
    return Promise.resolve(
      new Response(JSON.stringify(respond(method)), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
  }

  try {
    return { calls, result: await run() }
  } finally {
    scope.fetch = original
  }
}

async function readJsonResponse(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>
}

describe('webhook — the existing Telegram Stars handlers keep working', () => {
  test('pre_checkout_query is still confirmed with ok: true', async () => {
    const { calls, result } = await withBotApiStub(
      () => ({ ok: true, result: true }),
      () =>
        handleStarsRequest(
          webhookRequest({
            update_id: 3,
            pre_checkout_query: { id: 'q-42', invoice_payload: 'stars-support:26:1' },
          }),
          { BOT_TOKEN },
        ),
    )

    assert.equal(result.status, 200)
    assert.deepEqual(await readJsonResponse(result), { ok: true, handled: 'pre_checkout_query' })
    assert.deepEqual(calls, [
      { method: 'answerPreCheckoutQuery', payload: { pre_checkout_query_id: 'q-42', ok: true } },
    ])
  })

  test('successful_payment is acknowledged without any Bot API call', async () => {
    const { calls, result } = await withBotApiStub(
      () => ({ ok: true }),
      () =>
        handleStarsRequest(
          webhookRequest(
            messageUpdate('', {
              successful_payment: { currency: 'XTR', total_amount: 26, invoice_payload: 'stars-support:26:1' },
            }),
          ),
          { BOT_TOKEN, ADMIN_CHAT_ID },
        ),
    )

    assert.equal(result.status, 200)
    assert.deepEqual(await readJsonResponse(result), { ok: true, handled: 'ignored' })
    assert.deepEqual(calls, [])
  })

  test('createInvoiceLink still produces a Stars invoice link', async () => {
    const { calls, result } = await withBotApiStub(
      () => ({ ok: true, result: 'https://t.me/$invoice-1' }),
      () =>
        handleStarsRequest(
          new Request('https://tire-pressure-calc.vercel.app/api/create-invoice', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ amount: 26 }),
          }),
          { BOT_TOKEN },
        ),
    )

    assert.equal(result.status, 200)
    assert.deepEqual(await readJsonResponse(result), { invoiceUrl: 'https://t.me/$invoice-1' })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].method, 'createInvoiceLink')
    assert.equal(calls[0].payload.currency, 'XTR')
    assert.equal(calls[0].payload.provider_token, '')
    assert.deepEqual(calls[0].payload.prices, [{ label: 'Поддержка калькулятора', amount: 26 }])
  })

  test('a plain message now travels through the feedback flow in the same webhook', async () => {
    const { calls, result } = await withBotApiStub(
      () => ({ ok: true }),
      () => handleStarsRequest(webhookRequest(messageUpdate('Есть баг')), { BOT_TOKEN, ADMIN_CHAT_ID }),
    )

    assert.equal(result.status, 200)
    assert.deepEqual(await readJsonResponse(result), { ok: true, handled: 'feedback_forwarded' })
    assert.deepEqual(
      calls.map((call) => call.method),
      ['sendMessage', 'copyMessage', 'sendMessage'],
    )
    assert.equal(calls[0].payload.chat_id, ADMIN_CHAT_ID)
    assert.equal(calls[1].payload.from_chat_id, USER_ID)
  })

  test('without BOT_TOKEN the webhook still refuses every request', async () => {
    const { calls, result } = await withBotApiStub(
      () => ({ ok: true }),
      () => handleStarsRequest(webhookRequest(messageUpdate('/start')), {}),
    )

    assert.equal(result.status, 500)
    assert.deepEqual(await readJsonResponse(result), {
      ok: false,
      error: 'BOT_TOKEN is not configured',
    })
    assert.deepEqual(calls, [])
  })
})
