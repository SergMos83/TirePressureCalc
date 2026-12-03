import { useState, type ReactNode } from 'react'
import StarIcon from '@/components/StarIcon'
import { getTranslations, type Locale } from '@/core/i18n'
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

interface StarsSupportCardProps {
  /** Active UI language of every caption and outcome line. */
  locale: Locale
}

const FEEDBACK_TONE_CLASS: Record<FeedbackView['tone'], string> = {
  neutral: 'text-app-muted',
  error: 'text-amber-500',
  success: 'text-app-accent',
}

const BUTTON_CLASS =
  'flex-1 rounded border border-app-border bg-app-bg px-2 py-2 text-sm leading-tight text-app-text active:opacity-80 disabled:opacity-60'
const SECONDARY_BUTTON_CLASS =
  'rounded border border-app-border bg-app-bg px-2 py-1 text-xs leading-tight text-app-text active:opacity-80 disabled:opacity-60'
const CUSTOM_SUBMIT_CLASS =
  'shrink-0 rounded border border-app-accent bg-app-accent px-3 text-sm leading-tight text-app-accent-text active:opacity-80 disabled:opacity-60'

export default function StarsSupportCard({ locale }: StarsSupportCardProps) {
  const t = getTranslations(locale)
  const [pendingAmount, setPendingAmount] = useState<number | null>(null)
  const [feedback, setFeedback] = useState<StarsFeedback | null>(null)
  const [isCustomOpen, setIsCustomOpen] = useState(false)
  const [customAmount, setCustomAmount] = useState('')

  const isBusy = pendingAmount !== null
  // Without a backend the tap cannot succeed, so say it calmly up front.
  const notConfigured = !isStarsConfigured()
  const feedbackViews: Record<StarsFeedback, FeedbackView> = {
    paid: {
      tone: 'success',
      text: (
        <>
          {t.starsPaid} <StarIcon className={INLINE_STAR_CLASS} />
        </>
      ),
    },
    cancelled: { tone: 'neutral', text: t.starsCancelled },
    pending: { tone: 'neutral', text: t.starsPending },
    failed: { tone: 'error', text: t.starsFailed },
    error: { tone: 'error', text: t.starsError },
    not_configured: { tone: 'neutral', text: t.starsNotConfigured },
    outside_telegram: { tone: 'neutral', text: t.starsOutsideTelegram },
    unsupported_client: { tone: 'neutral', text: t.starsUnsupportedClient },
    invalid_amount: {
      tone: 'error',
      text: (
        <>
          {t.starsInvalid(STARS_MIN_AMOUNT, STARS_MAX_AMOUNT)}.{' '}
          <StarIcon className={INLINE_STAR_CLASS} />
        </>
      ),
    },
  }

  const view: FeedbackView | null =
    feedback !== null
      ? feedbackViews[feedback]
      : notConfigured
        ? feedbackViews.not_configured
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
        <p className="text-sm font-medium text-app-text">{t.starsTitle}</p>
        <p className="text-xs text-app-muted">{t.starsSubtitle}</p>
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
        {isCustomOpen ? t.starsCustomClose : t.starsCustomOpen}
      </button>

      {isCustomOpen && (
        <div className="flex gap-2">
          <input
            aria-label={t.starsCustomAria(STARS_MIN_AMOUNT, STARS_MAX_AMOUNT)}
            className="min-w-0 flex-1 rounded border border-app-border bg-app-bg p-2 text-center text-sm text-app-text disabled:opacity-60"
            disabled={isBusy}
            inputMode="numeric"
            onChange={(event) => setCustomAmount(sanitizeStarAmount(event.target.value))}
            placeholder={t.starsCustomPlaceholder}
            type="text"
            value={customAmount}
          />
          <button
            className={CUSTOM_SUBMIT_CLASS}
            disabled={isBusy}
            onClick={submitCustomAmount}
            type="button"
          >
            {isBusy ? '…' : t.starsSend}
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
