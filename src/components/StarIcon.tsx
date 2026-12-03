interface StarIconProps {
  /** Tailwind sizing / alignment classes; the fill stays the brand gold. */
  className?: string
}

/** Crisp inline gold star — the system emoji rendered differently on every platform. */
export default function StarIcon({ className = 'size-4' }: StarIconProps) {
  return (
    <svg aria-hidden="true" className={className} fill="#F59E0B" viewBox="0 0 24 24">
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01z" />
    </svg>
  )
}
