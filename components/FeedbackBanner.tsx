export type Feedback = { kind: "success" | "error"; message: string };

// The live region stays mounted so screen readers announce each new message.
export function FeedbackBanner({ feedback }: { feedback: Feedback | null }) {
  return (
    <div aria-live="polite">
      {feedback?.kind === "success" && (
        <p
          role="status"
          className="rounded-lg border border-available-line bg-available-bg px-4 py-3 text-sm text-available-fg"
        >
          {feedback.message}
        </p>
      )}
      {feedback?.kind === "error" && (
        <p
          role="alert"
          className="rounded-lg bg-error-container px-4 py-3 text-sm text-on-error-container"
        >
          {feedback.message}
        </p>
      )}
    </div>
  );
}
