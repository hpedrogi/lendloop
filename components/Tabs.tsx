"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";

type Tab<T extends string> = { id: T; label: string };

type TabsProps<T extends string> = {
  label: string;
  tabs: readonly Tab<T>[];
  activeId: T;
  onChange: (id: T) => void;
  // Only the active panel is rendered, so inactive sections run no queries.
  children: ReactNode;
};

// WAI-ARIA tabs with automatic activation: arrow keys move and select, Home and
// End jump to the ends, and only the active tab sits in the Tab order.
export function Tabs<T extends string>({
  label,
  tabs,
  activeId,
  onChange,
  children,
}: TabsProps<T>) {
  const id = useId();
  const tabRefs = useRef(new Map<T, HTMLButtonElement>());
  const tabId = (tab: T) => `${id}-tab-${tab}`;
  const panelId = `${id}-panel`;

  function select(tab: T) {
    onChange(tab);
    tabRefs.current.get(tab)?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const index = tabs.findIndex((tab) => tab.id === activeId);
    const targets: Record<string, number> = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const target = targets[event.key];
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    select(tabs[target].id);
  }

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label={label}
        className="flex gap-1 overflow-x-auto border-b border-line"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeId;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                if (element === null) {
                  tabRefs.current.delete(tab.id);
                } else {
                  tabRefs.current.set(tab.id, element);
                }
              }}
              type="button"
              role="tab"
              id={tabId(tab.id)}
              aria-selected={isActive}
              aria-controls={isActive ? panelId : undefined}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onChange(tab.id)}
              onKeyDown={handleKeyDown}
              className={`focus-ring -mb-px shrink-0 rounded-t-md border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
                isActive
                  ? "border-primary text-primary"
                  : "border-transparent text-ink-muted hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={tabId(activeId)}
        tabIndex={0}
        className="focus-ring rounded-lg"
      >
        {children}
      </div>
    </div>
  );
}
