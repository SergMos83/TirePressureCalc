import { useEffect, useState, type RefObject } from 'react'

/** How much of the element must enter the viewport to count as visible. */
const VISIBILITY_THRESHOLD = 0.2

/**
 * Tells whether the referenced element is currently visible in the viewport.
 *
 * Used by the sticky result bar, which hides itself as soon as the real result
 * card is on screen. Fails soft: without `IntersectionObserver`, while `enabled`
 * is `false`, or before the element is mounted the answer is `false`, so the
 * caller keeps its fallback UI.
 */
export function useElementVisibility<T extends Element>(
  ref: RefObject<T | null>,
  enabled = true,
): boolean {
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (!enabled || element === null || typeof IntersectionObserver === 'undefined') {
      setIsVisible(false)
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry !== undefined) {
          setIsVisible(entry.isIntersecting)
        }
      },
      { threshold: VISIBILITY_THRESHOLD },
    )
    observer.observe(element)

    return () => observer.disconnect()
  }, [ref, enabled])

  return isVisible
}
