import { RETURN_RATING_MAX } from "@/convex/lib/constants";

export function StarShape({ isFilled, className }: { isFilled: boolean; className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={isFilled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
      className={`${className} ${isFilled ? "text-trusted-line" : "text-line-strong"}`}
    >
      <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
    </svg>
  );
}

// Read-only display; the label carries the value for assistive technology.
export function RatingStars({ rating }: { rating: number }) {
  const stars = Array.from({ length: RETURN_RATING_MAX }, (_, index) => index + 1);
  return (
    <span
      role="img"
      aria-label={`Rated ${rating} out of ${RETURN_RATING_MAX}`}
      className="inline-flex gap-0.5"
    >
      {stars.map((star) => (
        <StarShape key={star} isFilled={star <= rating} className="size-3.5" />
      ))}
    </span>
  );
}
