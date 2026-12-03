import { useState, type ReactNode } from 'react'
import StarIcon from '@/components/StarIcon'
import {
  STARS_MAX_AMOUNT,
  STARS_MIN_AMOUNT,
  isStarsConfigured,
  openStarsDonation,
} from '@/services/stars'
import { triggerHapticNotification } from '@/telegram/webApp'
import type { StarsDonationOutcome } from '@/types/stars'

/**
 * Telegram Stars support block shown under the result card.
 *
 * Three preset tiers (1 star as a thank-you, 26 and 29 in honour of the two
 * most common wheel sizes) plus a toggleable custom amount. Every outcome — no
 * backend yet, offline handler, desktop browser, cancelled or paid — is rendered
 * as one calm inline line, never as an `alert()` or an unhandled rejection.
 * The star is an inline SVG (`@/components/StarIcon`), so it looks identical on
 * every platform instead of following the system emoji font.
 */

/** Cycling-themed tiers: 26" / 29" are the classic MTB wheel diameters. */
const PRESET_STAR_AMOUNTS: readonly number[] = [1, 26, 29]

/** Keeps the icon on the text baseline inside a sentence. */
const INLINE_STAR_CLASS = 'inline size-4 align-text-bottom'

/** Banner kind: a donation outcome, or a locally validated amount. */
type StarsFeedback = StarsDonationOutcome | 'invalid_amount'

interface FeedbackView {
  tone: 'neutral' | 'error' | 'success'
  text: ReactNode
}

const FEEDBACK_VIEWS: Record<StarsFeedback, FeedbackView> = {
  paid: {
    tone: 'success',
    text: (
      <>
        Спасибо за поддержку проекта! <StarIcon className={INLINE_STAR_CLASS} />
      </>
    ),
  },
  cancelled: { tone: 'neutral', text: 'Оплата отменена — звёзды не списаны.' },
  pending: { tone: 'neutral', text: 'Платёж обрабатывается — окно оплаты ещё открыто.' },
  failed: { tone: 'error', text: 'Оплата не прошла. Попробуйте ещё раз.' },
  error: { tone: 'error', text: 'Сервис оплаты временно недоступен. Попробуйте позже.' },
  not_configured: {
    tone: 'neutral',
    text: 'Оплата звёздами скоро заработает — спасибо за интерес!',
  },
  outside_telegram: {
    tone: 'neutral',
    text: 'Откройте мини-приложение в Telegram, чтобы отправить звёзды.',
  },
  unsupported_client: {
    tone: 'neutral',
    text: 'Обновите Telegram, чтобы поддержать проект звёздами.',
  },
  invalid_amount: {
    tone: 'error',
    text: (
      <>
        Введите целое число от {STARS_MIN_AMOUNT} до {STARS_MAX_AMOUNT}{' '}
        <StarIcon className={INLINE_STAR_CLASS} />.
      </>
    ),
  },
}

const FEEDBACK_TONE_CLASS: Record<FeedbackView['tone'], string> = {
  neutral: 'text-app-muted',
  error: 'text-amber-500',
  success: 'text-app-accent',
}

const BUTTON_CLASS =
  'flex-1 rounded border border-app-border bg-app-bg px-2 py-2 text-sm text-app-text active:opacity-80 disabled:opacity-60'
const SECONDARY_BUTTON_CLASS =
  'rounded border border-app-border bg-app-bg px-2 py-1 text-xs text-app-text active:opacity-80 disabled:opacity-60'
const CUSTOM_SUBMIT_CLASS =
  'shrink-0 rounded border border-app-accent bg-app-accent px-3 text-sm text-app-accent-text active:opacity-80 disabled:opacity-60'

export default function StarsSupportCard() {
  const [pendingAmount, setPendingAmount] = useState<number | null>(null)
  const [feedback, setFeedback] = useState<StarsFeedback | null>(null)
  const [isCustomOpen, setIsCustomOpen] = useState(false)
  const [customAmount, setCustomAmount] = useState('')

  const isBusy = pendingAmount !== null
  // Without a backend the tap cannot succeed, so say it calmly up front.
  const notConfigured = !isStarsConfigured()
  const view: FeedbackView | null =
    feedback !== null
      ? FEEDBACK_VIEWS[feedback]
      : notConfigured
        ? FEEDBACK_VIEWS.not_configured
        : null

  const donate = (amountStars: number) => {
    if (isBusy) {
      return
    }
    if (!isValidStarAmount(amountStars)) {
      setFeedback('invalid_amount')
      return
    }

    setPendingAmount(amountStars)
    setFeedback(null)
    void openStarsDonation(amountStars)
      .then((outcome) => {
        setPendingAmount(null)
        setFeedback(outcome)
        notifyHaptic(outcome)
      })
      .catch(() => {
        // `openStarsDonation` never rejects, but the UI stays safe if it does.
        setPendingAmount(null)
        setFeedback('error')
        triggerHapticNotification('warning')
      })
  }

  const submitCustomAmount = () => {
    const amountStars = customAmount === '' ? Number.NaN : Number(customAmount)
    donate(amountStars)
  }

  return (
    <section className="flex flex-col gap-2 rounded border border-app-border bg-app-surface p-3">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-app-text">Поддержать развитие калькулятора</p>
        <p className="text-xs text-app-muted">
          Разово, без подписки — столько звёзд, сколько не жалко.
        </p>
      </div>

      <div className="flex gap-2">
        {PRESET_STAR_AMOUNTS.map((amountStars) => (
          <button
            key={amountStars}
            aria-busy={pendingAmount === amountStars}
            className={BUTTON_CLASS}
            disabled={isBusy}
            onClick={() => donate(amountStars)}
            type="button"
          >
            {pendingAmount === amountStars ? (
              '…'
            ) : (
              <span className="inline-flex items-center justify-center gap-1">
                {amountStars}
                <StarIcon />
              </span>
            )}
          </button>
        ))}
      </div>

      <button
        className={SECONDARY_BUTTON_CLASS}
        disabled={isBusy}
        onClick={() => setIsCustomOpen((isOpen) => !isOpen)}
        type="button"
      >
        {isCustomOpen ? 'Скрыть своё количество' : 'Своё количество'}
      </button>

      {isCustomOpen && (
        <div className="flex gap-2">
          <input
            aria-label={`Своё количество звёзд, от ${STARS_MIN_AMOUNT} до ${STARS_MAX_AMOUNT}`}
            className="min-w-0 flex-1 rounded border border-app-border bg-app-bg p-2 text-center text-sm text-app-text disabled:opacity-60"
            disabled={isBusy}
            inputMode="numeric"
            onChange={(event) => setCustomAmount(sanitizeStarAmount(event.target.value))}
            placeholder="20, 32 или 700"
            type="text"
            value={customAmount}
          />
          <button
            className={CUSTOM_SUBMIT_CLASS}
            disabled={isBusy}
            onClick={submitCustomAmount}
            type="button"
          >
            {isBusy ? '…' : 'Отправить'}
          </button>
        </div>
      )}

      {view !== null && (
        <p aria-live="polite" className={`text-xs ${FEEDBACK_TONE_CLASS[view.tone]}`}>
          {view.text}
        </p>
      )}
    </section>
  )
}

function isValidStarAmount(amountStars: number): boolean {
  return (
    Number.isInteger(amountStars) &&
    amountStars >= STARS_MIN_AMOUNT &&
    amountStars <= STARS_MAX_AMOUNT
  )
}

/**
 * Keeps the first number of what was typed: a pasted "20, 32 или 700" becomes
 * `20`, not `2032700`. Stars are integers, so only digits survive.
 */
function sanitizeStarAmount(raw: string): string {
  const match = /\d+/.exec(raw)
  return match === null ? '' : match[0].slice(0, 4)
}

function notifyHaptic(outcome: StarsDonationOutcome): void {
  if (outcome === 'paid') {
    triggerHapticNotification('success')
    return
  }
  if (outcome === 'error' || outcome === 'failed') {
    triggerHapticNotification('warning')
  }
}
