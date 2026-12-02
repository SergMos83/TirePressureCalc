/**
 * Telegram feedback / bug-report flow — stateless, zero-dependency.
 *
 * Lives next to `stars-worker.ts` (deployed through `api/webhook.ts`) and shares
 * its Bot API transport: this module never calls `fetch` itself, it receives a
 * `TelegramApiCaller`. That keeps it plain orchestration — no storage, no
 * runtime globals — so it is unit-testable with a recording fake.
 *
 * Flow
 *   `/start`                      → welcome message + inline keyboard (calculator + 🛠)
 *   `/start feedback`, `/feedback`,
 *   `start_feedback` callback     → force-reply prompt
 *   any other user message        → copied to `ADMIN_CHAT_ID` behind a `[UID:<id>]` header
 *   developer reply to a header   → delivered back to that user
 *
 * `ADMIN_CHAT_ID` is optional: without it every feedback branch stays a no-op and
 * the existing Stars handlers keep working unchanged.
 */

/** Fallback Mini App URL used by the `/start` keyboard. */
export const DEFAULT_WEB_APP_URL = 'https://tire-pressure-calc.vercel.app/'

/** `callback_data` of the "🛠 Сообщить о баге / Идея" inline button. */
export const START_FEEDBACK_CALLBACK = 'start_feedback'

/** Name of the `/feedback` command and of the `/start <payload>` deep link. */
export const FEEDBACK_COMMAND = 'feedback'

/** Welcome text of `/start` (only the `feedback` payload skips it). */
export const START_WELCOME_TEXT =
  '👋 Привет! Это калькулятор давления в шинах для велосипеда.\n\n' +
  'Открой мини-приложение, чтобы подобрать давление под свой байк, вес и стиль катания. ' +
  'Нашёл баг или есть идея — напиши сюда, я всё читаю сам.'

/** Prompt shown with the native "reply" composer (`force_reply`). */
export const FEEDBACK_PROMPT_TEXT =
  '🛠 Напишите ваше сообщение, баг-репорт или идею одним сообщением (можно прикрепить скриншот). ' +
  'Я сразу передам его разработчику.'

/** Placeholder of the forced reply field. */
export const FEEDBACK_PROMPT_PLACEHOLDER = 'Опишите баг или идею...'

/** Confirmation sent to the user once the report reached the developer. */
export const FEEDBACK_THANKS_TEXT = '✅ Спасибо! Сообщение отправлено разработчику.'

/** Calm failure line for the user when the report could not be delivered. */
export const FEEDBACK_DELIVERY_FAILED_TEXT =
  '⚠️ Не удалось передать сообщение разработчику. Попробуйте, пожалуйста, ещё раз позже.'

/** Prefix of a developer answer, so the user sees who is talking. */
export const FEEDBACK_REPLY_PREFIX = '💬 Ответ разработчика:\n\n'

/** Confirmation sent to the developer after a successful answer. */
export const FEEDBACK_REPLY_CONFIRM_TEXT = '✅ Ответ отправлен пользователю.'

/** Failure line for the developer when the answer could not be delivered. */
export const FEEDBACK_REPLY_FAILED_TEXT = '⚠️ Не удалось отправить ответ пользователю.'

/** Message fields that make a message worth forwarding (text is handled apart). */
const FORWARDABLE_ATTACHMENTS: readonly string[] = [
  'photo',
  'document',
  'video',
  'audio',
  'voice',
  'video_note',
  'animation',
  'sticker',
]

/** Maximum nesting of `reply_to_message` that is still inspected. */
const MAX_REPLY_DEPTH = 3

/** Environment values the feedback flow reads. */
export interface FeedbackEnv {
  /**
   * Numeric Telegram user id of the developer. Optional by design: when it is
   * missing or not numeric the flow is simply inactive (no crash, no retry).
   */
  readonly ADMIN_CHAT_ID?: string
  /** Public HTTPS URL of the mini app; defaults to `DEFAULT_WEB_APP_URL`. */
  readonly WEB_APP_URL?: string
}

/**
 * Minimal Bot API transport: call `method` with a JSON `payload`.
 *
 * `true` means Telegram answered `ok: true`. The caller must never reject —
 * `false` is the single failure signal.
 */
export type TelegramApiCaller = (
  method: string,
  payload: Record<string, unknown>,
) => Promise<boolean>

/** What the webhook did with one update — reported in the `{ handled }` answer. */
export type FeedbackOutcome =
  | 'ignored'
  | 'start'
  | 'feedback_prompt'
  | 'feedback_forwarded'
  | 'feedback_reply'
  | 'error'

/**
 * Handles one Telegram `Update` for the feedback flow.
 *
 * Never rejects: the webhook must always answer 2xx, otherwise Telegram retries
 * the same update forever. Updates the flow does not own (including
 * `successful_payment`) resolve to `'ignored'` without a single Bot API call.
 */
export async function handleFeedbackUpdate(
  update: unknown,
  env: FeedbackEnv,
  callApi: TelegramApiCaller,
): Promise<FeedbackOutcome> {
  try {
    return await dispatch(update, env, callApi)
  } catch {
    return 'error'
  }
}

async function dispatch(
  update: unknown,
  env: FeedbackEnv,
  callApi: TelegramApiCaller,
): Promise<FeedbackOutcome> {
  if (!isRecord(update)) {
    return 'ignored'
  }

  const adminChatId = readAdminChatId(env)
  const webAppUrl = readWebAppUrl(env)

  const callback = readCallbackQuery(update.callback_query)
  if (callback !== null) {
    if (callback.data !== START_FEEDBACK_CALLBACK) {
      return 'ignored'
    }
    // Answer first: the button keeps its loading spinner for 30 s otherwise.
    await callApi('answerCallbackQuery', { callback_query_id: callback.id })
    if (callback.message === null) {
      return 'ignored'
    }
    await sendFeedbackPrompt(callback.message.chat.id, callApi)
    return 'feedback_prompt'
  }

  const message = readMessage(update.message)
  if (message === null) {
    return 'ignored'
  }

  // The developer answering a forwarded header message: one-tap reply.
  if (adminChatId !== null && message.from !== null && String(message.from.id) === adminChatId) {
    if (await replyToReportedUser(message, adminChatId, callApi)) {
      return 'feedback_reply'
    }
  }

  const command = parseCommand(message.text)
  if (command !== null) {
    if (command.name === FEEDBACK_COMMAND) {
      await sendFeedbackPrompt(message.chat.id, callApi)
      return 'feedback_prompt'
    }
    if (command.name === 'start') {
      if (command.payload === FEEDBACK_COMMAND) {
        await sendFeedbackPrompt(message.chat.id, callApi)
        return 'feedback_prompt'
      }
      await callApi('sendMessage', buildStartMessage(message.chat, webAppUrl))
      return 'start'
    }
    // Any other command keeps the old, silent behaviour.
    return 'ignored'
  }

  // A bare "/" is not a bug report either: slash messages never reach the developer.
  if (message.text.trimStart().startsWith('/')) {
    return 'ignored'
  }

  // Payments and service messages are not feedback.
  if (adminChatId === null || !message.hasContent) {
    return 'ignored'
  }
  if (String(message.chat.id) === adminChatId) {
    return 'ignored'
  }

  return (await forwardToDeveloper(message, adminChatId, callApi)) ? 'feedback_forwarded' : 'error'
}

/** Inline keyboard button: `web_app` is private-chat only, so groups get a link. */
type InlineKeyboardButton =
  | { readonly text: string; readonly web_app: { readonly url: string } }
  | { readonly text: string; readonly url: string }
  | { readonly text: string; readonly callback_data: string }

/** `/start` answer: the mini app plus the feedback entry point, side by side. */
function buildStartMessage(chat: TelegramChat, webAppUrl: string): Record<string, unknown> {
  const calculatorButton: InlineKeyboardButton =
    chat.type === 'private'
      ? { text: '🧮 Открыть калькулятор', web_app: { url: webAppUrl } }
      : { text: '🧮 Открыть калькулятор', url: webAppUrl }
  const feedbackButton: InlineKeyboardButton = {
    text: '🛠 Сообщить о баге / Идея',
    callback_data: START_FEEDBACK_CALLBACK,
  }

  return {
    chat_id: chat.id,
    text: START_WELCOME_TEXT,
    reply_markup: { inline_keyboard: [[calculatorButton, feedbackButton]] },
  }
}

/** Asks for the report with the native reply composer, so the next message is it. */
async function sendFeedbackPrompt(chatId: number, callApi: TelegramApiCaller): Promise<void> {
  await callApi('sendMessage', {
    chat_id: chatId,
    text: FEEDBACK_PROMPT_TEXT,
    reply_markup: {
      force_reply: true,
      selective: true,
      input_field_placeholder: FEEDBACK_PROMPT_PLACEHOLDER,
    },
  })
}

/**
 * Sends the developer a `[UID:<id>]` header and then `copyMessage`s the report,
 * so text, screenshots and captions arrive intact (a forward would hide the
 * author). The user only hears "sent" when both calls succeeded.
 */
async function forwardToDeveloper(
  message: TelegramMessage,
  adminChatId: string,
  callApi: TelegramApiCaller,
): Promise<boolean> {
  const from = message.from
  if (from === null) {
    return false
  }

  const headerSent = await callApi('sendMessage', {
    chat_id: adminChatId,
    text: buildHeaderText(from),
  })
  const copied = await callApi('copyMessage', {
    chat_id: adminChatId,
    from_chat_id: message.chat.id,
    message_id: message.messageId,
  })

  if (!headerSent || !copied) {
    await callApi('sendMessage', {
      chat_id: message.chat.id,
      text: FEEDBACK_DELIVERY_FAILED_TEXT,
    })
    return false
  }

  await callApi('sendMessage', { chat_id: message.chat.id, text: FEEDBACK_THANKS_TEXT })
  return true
}

/** `📩 Новое обращение [UID:42] от Сергей М (@sergm):` — the reply anchor. */
function buildHeaderText(user: TelegramUser): string {
  const username = user.username === null ? 'без_username' : user.username
  return `📩 Новое обращение [UID:${user.id}] от ${displayName(user)} (@${username}):`
}

/**
 * One-tap answer: the developer replies to a forwarded header, the `[UID:<id>]`
 * inside it tells where the answer goes.
 */
async function replyToReportedUser(
  message: TelegramMessage,
  adminChatId: string,
  callApi: TelegramApiCaller,
): Promise<boolean> {
  if (message.replyTo === null) {
    return false
  }

  const targetUserId = extractUserId(message.replyTo.text)
  const replyText = message.text.trim()
  if (targetUserId === null || replyText === '') {
    return false
  }

  const delivered = await callApi('sendMessage', {
    chat_id: targetUserId,
    text: `${FEEDBACK_REPLY_PREFIX}${replyText}`,
  })
  await callApi('sendMessage', {
    chat_id: adminChatId,
    text: delivered ? FEEDBACK_REPLY_CONFIRM_TEXT : FEEDBACK_REPLY_FAILED_TEXT,
  })

  return delivered
}

/** Telegram user as read from an update (only the fields the flow prints). */
interface TelegramUser {
  readonly id: number
  readonly firstName: string
  readonly lastName: string
  readonly username: string | null
}

/** Chat: `id` addresses the answer, `type` decides which keyboard is allowed. */
interface TelegramChat {
  readonly id: number
  readonly type: string
}

/** Message subset the flow needs; `replyTo` is read one nesting level at a time. */
interface TelegramMessage {
  readonly messageId: number
  readonly chat: TelegramChat
  readonly from: TelegramUser | null
  /** `text`, or `caption` for media messages. */
  readonly text: string
  /** `true` when there is text, a caption or an attachment worth copying. */
  readonly hasContent: boolean
  readonly replyTo: TelegramMessage | null
}

/** `callback_query` subset: id to answer, data to match, chat to prompt. */
interface TelegramCallbackQuery {
  readonly id: string
  readonly data: string
  readonly message: TelegramMessage | null
}

/** Commands arrive as `/name` or `/name@BotName`, optionally with a payload. */
interface BotCommand {
  readonly name: string
  readonly payload: string
}

function readMessage(value: unknown, depth = 0): TelegramMessage | null {
  if (!isRecord(value) || depth > MAX_REPLY_DEPTH) {
    return null
  }

  const messageId = value.message_id
  const chat = readChat(value.chat)
  if (typeof messageId !== 'number' || !Number.isSafeInteger(messageId) || chat === null) {
    return null
  }

  const text = readMessageText(value)
  return {
    messageId,
    chat,
    from: readUser(value.from),
    text,
    hasContent: text.trim() !== '' || hasAttachment(value),
    replyTo: readMessage(value.reply_to_message, depth + 1),
  }
}

function readChat(value: unknown): TelegramChat | null {
  if (!isRecord(value)) {
    return null
  }
  const id = value.id
  if (typeof id !== 'number' || !Number.isSafeInteger(id)) {
    return null
  }
  return { id, type: typeof value.type === 'string' ? value.type : 'private' }
}

function readUser(value: unknown): TelegramUser | null {
  if (!isRecord(value)) {
    return null
  }
  const id = value.id
  if (typeof id !== 'number' || !Number.isSafeInteger(id)) {
    return null
  }
  return {
    id,
    firstName: typeof value.first_name === 'string' ? value.first_name : '',
    lastName: typeof value.last_name === 'string' ? value.last_name : '',
    username: typeof value.username === 'string' && value.username !== '' ? value.username : null,
  }
}

function readCallbackQuery(value: unknown): TelegramCallbackQuery | null {
  if (!isRecord(value)) {
    return null
  }
  const id = value.id
  if (typeof id !== 'string' || id === '') {
    return null
  }
  return {
    id,
    data: typeof value.data === 'string' ? value.data : '',
    message: readMessage(value.message),
  }
}

/** A caption is the "text" of a screenshot or a video, so both are read. */
function readMessageText(value: Record<string, unknown>): string {
  if (typeof value.text === 'string') {
    return value.text
  }
  return typeof value.caption === 'string' ? value.caption : ''
}

function hasAttachment(value: Record<string, unknown>): boolean {
  return FORWARDABLE_ATTACHMENTS.some((key) => value[key] !== undefined)
}

function displayName(user: TelegramUser): string {
  const fullName = [user.firstName, user.lastName].filter((part) => part !== '').join(' ')
  return fullName === '' ? 'без имени' : fullName
}

/**
 * `ADMIN_CHAT_ID` is optional and never trusted blindly: anything but a numeric
 * id (missing variable, placeholder text, stray space) disables the flow instead
 * of crashing the webhook.
 */
function readAdminChatId(env: FeedbackEnv): string | null {
  const raw = typeof env.ADMIN_CHAT_ID === 'string' ? env.ADMIN_CHAT_ID.trim() : ''
  return /^-?\d{1,20}$/.test(raw) ? raw : null
}

/** Only an absolute HTTPS URL may be handed to Telegram as a `web_app` URL. */
function readWebAppUrl(env: FeedbackEnv): string {
  const raw = typeof env.WEB_APP_URL === 'string' ? env.WEB_APP_URL.trim() : ''
  return raw.startsWith('https://') ? raw : DEFAULT_WEB_APP_URL
}

function parseCommand(text: string): BotCommand | null {
  if (!text.startsWith('/')) {
    return null
  }

  const parts = text.slice(1).split(/\s+/)
  // `/start@BikeTPCbot` is the same command in a group: drop the bot suffix.
  const name = (parts[0] ?? '').split('@')[0]?.toLowerCase() ?? ''
  if (name === '') {
    return null
  }

  return { name, payload: parts.slice(1).join(' ').trim().toLowerCase() }
}

/** Pulls the user id out of a forwarded `[UID:42]` header. */
function extractUserId(text: string): number | null {
  const match = /\[UID:(\d+)\]/.exec(text)
  if (match === null) {
    return null
  }

  const parsed = Number(match[1])
  return Number.isSafeInteger(parsed) ? parsed : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
