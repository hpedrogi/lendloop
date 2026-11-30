"use client";

import { useId, type ChangeEvent } from "react";
import {
  TOOL_CATEGORIES,
  TOOL_CATEGORY_LABELS,
  TOOL_CONDITIONS,
  TOOL_CONDITION_LABELS,
  type ToolCategory,
  type ToolCondition,
} from "@/convex/lib/constants";
import { END_BEFORE_START_MESSAGE } from "@/lib/borrow-request-schema";
import { FIELD_CLASS, LABEL_CLASS } from "@/lib/form-styles";
import type { ToolFilters as Filters } from "@/lib/tool-filters";

type ToolFiltersProps = {
  filters: Filters;
  onChange: (filters: Filters) => void;
  onReset: () => void;
};

export function ToolFilters({ filters, onChange, onReset }: ToolFiltersProps) {
  const id = useId();
  const isRangeReversed = filters.from !== "" && filters.to !== "" && filters.to < filters.from;
  const rangeErrorId = `${id}-range-error`;

  function update<K extends keyof Filters>(key: K, value: Filters[K]) {
    onChange({ ...filters, [key]: value });
  }

  function handleText(key: "name" | "description" | "from" | "to") {
    return (event: ChangeEvent<HTMLInputElement>) => update(key, event.target.value);
  }

  return (
    <form
      role="search"
      aria-label="Filter tools"
      onSubmit={(event) => event.preventDefault()}
      className="grid grid-cols-1 gap-4 rounded-2xl border border-line bg-card p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-6"
    >
      <div>
        <label htmlFor={`${id}-name`} className={LABEL_CLASS}>
          Name
        </label>
        <input
          id={`${id}-name`}
          type="search"
          value={filters.name}
          onChange={handleText("name")}
          placeholder="e.g. drill"
          className={FIELD_CLASS}
        />
      </div>
      <div>
        <label htmlFor={`${id}-category`} className={LABEL_CLASS}>
          Category
        </label>
        <select
          id={`${id}-category`}
          value={filters.category}
          onChange={(event) => update("category", event.target.value as ToolCategory | "")}
          className={FIELD_CLASS}
        >
          <option value="">All categories</option>
          {TOOL_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {TOOL_CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-condition`} className={LABEL_CLASS}>
          Condition
        </label>
        <select
          id={`${id}-condition`}
          value={filters.condition}
          onChange={(event) => update("condition", event.target.value as ToolCondition | "")}
          className={FIELD_CLASS}
        >
          <option value="">Any condition</option>
          {TOOL_CONDITIONS.map((condition) => (
            <option key={condition} value={condition}>
              {TOOL_CONDITION_LABELS[condition]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-description`} className={LABEL_CLASS}>
          Description
        </label>
        <input
          id={`${id}-description`}
          type="search"
          value={filters.description}
          onChange={handleText("description")}
          placeholder="e.g. batteries"
          className={FIELD_CLASS}
        />
      </div>
      <fieldset className="grid grid-cols-2 gap-2 sm:col-span-2">
        <legend className="sr-only">Available between</legend>
        <div>
          <label htmlFor={`${id}-from`} className={LABEL_CLASS}>
            From
          </label>
          <input
            id={`${id}-from`}
            type="date"
            value={filters.from}
            onChange={handleText("from")}
            className={FIELD_CLASS}
          />
        </div>
        <div>
          <label htmlFor={`${id}-to`} className={LABEL_CLASS}>
            To
          </label>
          <input
            id={`${id}-to`}
            type="date"
            value={filters.to}
            min={filters.from || undefined}
            onChange={handleText("to")}
            aria-invalid={isRangeReversed || undefined}
            aria-describedby={isRangeReversed ? rangeErrorId : undefined}
            className={FIELD_CLASS}
          />
        </div>
        {isRangeReversed && (
          <p id={rangeErrorId} className="col-span-2 text-xs text-error">
            {END_BEFORE_START_MESSAGE}
          </p>
        )}
      </fieldset>
      <div className="flex items-center justify-between gap-4 sm:col-span-2 lg:col-span-6">
        <p className="text-xs text-ink-subtle">
          Pick both dates to see only tools free for the whole period.
        </p>
        <button
          type="button"
          onClick={onReset}
          className="focus-ring rounded-full border border-line px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-muted"
        >
          Clear filters
        </button>
      </div>
    </form>
  );
}
