export function FilterPill({
  isPressed,
  onClick,
  children,
}: {
  isPressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={isPressed}
      onClick={onClick}
      className={`focus-ring rounded-full px-5 py-2 text-xs transition-colors ${
        isPressed
          ? "bg-primary font-semibold text-on-primary shadow-sm"
          : "border border-line bg-card font-medium text-ink hover:bg-muted"
      }`}
    >
      {children}
    </button>
  );
}
