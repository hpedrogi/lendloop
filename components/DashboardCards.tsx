"use client";

import { useId, type ReactNode } from "react";

// Building blocks shared by the admin overview sections.

export function Panel({
  title,
  subtitle,
  aside,
  children,
}: {
  title: string;
  subtitle?: string;
  // Shown at the top-right of the header, e.g. a status pill.
  aside?: ReactNode;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-2xl border border-line bg-card p-5 shadow-sm"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id={headingId} className="font-serif text-xl text-ink">
            {title}
          </h2>
          {subtitle !== undefined && <p className="mt-1 text-xs text-ink-subtle">{subtitle}</p>}
        </div>
        {aside}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

type StatProps = {
  label: string;
  value: string;
  hint?: string;
  // Makes the card a button, e.g. to open the rows behind the number.
  onSelect?: () => void;
  // False when the button navigates instead of opening a dialog.
  opensDialog?: boolean;
};

export function Stat({ label, value, hint, onSelect, opensDialog = true }: StatProps) {
  const labelId = useId();
  const valueId = useId();
  const content = (
    <>
      <span id={labelId} className="block text-xs font-medium text-ink-subtle uppercase">
        {label}
      </span>
      <span id={valueId} className="mt-1 block font-serif text-2xl text-ink">
        {value}
      </span>
      {hint !== undefined && <span className="mt-1 block text-xs text-ink-subtle">{hint}</span>}
    </>
  );

  if (onSelect === undefined) {
    return (
      <div role="group" aria-labelledby={labelId} className="rounded-xl bg-muted px-4 py-3">
        {content}
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-haspopup={opensDialog ? "dialog" : undefined}
      aria-labelledby={`${labelId} ${valueId}`}
      onClick={onSelect}
      className="focus-ring w-full cursor-pointer rounded-xl bg-muted px-4 py-3 text-left transition-colors hover:bg-line"
    >
      {content}
    </button>
  );
}
