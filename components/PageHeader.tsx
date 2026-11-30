import type { ReactNode } from "react";

type PageHeaderProps = {
  eyebrow: string;
  title: string;
  description: ReactNode;
};

export function PageHeader({ eyebrow, title, description }: PageHeaderProps) {
  return (
    <header className="space-y-2">
      <p className="flex items-center gap-2 font-mono text-xs font-medium tracking-wider text-primary uppercase">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-secondary" />
        {eyebrow}
      </p>
      <h1 className="text-headline-lg text-ink">{title}</h1>
      <p className="max-w-2xl text-sm text-ink-subtle sm:text-base">{description}</p>
    </header>
  );
}
