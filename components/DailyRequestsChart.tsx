import { formatLocalIsoDate } from "@/lib/local-date";

type DailyCount = { date: string; count: number };

function describeDay({ date, count }: DailyCount): string {
  return `${formatLocalIsoDate(date)}: ${count} ${count === 1 ? "request" : "requests"}`;
}

const BAR_CLASS = "w-full rounded-t bg-primary transition-colors group-hover:bg-primary-hover";

// A single series, so one hue and no legend: the heading names it. Each
// column is as tall as the plot so the hover target is bigger than the bar,
// and the hidden table gives screen readers the same numbers in order. With
// onSelectDay, bars of days that had requests become buttons; an empty day
// has nothing to show.
export function DailyRequestsChart({
  days,
  onSelectDay,
}: {
  days: DailyCount[];
  onSelectDay?: (date: string) => void;
}) {
  const maxCount = Math.max(0, ...days.map((day) => day.count));
  const firstDay = days.at(0);
  const lastDay = days.at(-1);

  return (
    <figure className="space-y-2">
      <div className="relative">
        <p className="absolute top-0 left-0 font-mono text-xs text-ink-subtle" aria-hidden="true">
          {maxCount}
        </p>
        <div className="ml-6 flex h-40 items-end gap-0.5 border-b border-line-strong">
          {days.map((day) => (
            <div key={day.date} className="group relative flex h-full flex-1 items-end">
              {onSelectDay !== undefined && day.count > 0 ? (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-label={describeDay(day)}
                  onClick={() => onSelectDay(day.date)}
                  className={`focus-ring cursor-pointer ${BAR_CLASS}`}
                  style={{ height: `${(day.count / maxCount) * 100}%` }}
                />
              ) : (
                <div
                  role="img"
                  aria-label={describeDay(day)}
                  className={BAR_CLASS}
                  style={{ height: maxCount === 0 ? 0 : `${(day.count / maxCount) * 100}%` }}
                />
              )}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-card shadow group-hover:block"
              >
                {describeDay(day)}
              </span>
            </div>
          ))}
        </div>
        {firstDay !== undefined && lastDay !== undefined && (
          <div
            className="ml-6 flex justify-between pt-1 font-mono text-xs text-ink-subtle"
            aria-hidden="true"
          >
            <span>{formatLocalIsoDate(firstDay.date)}</span>
            <span>{formatLocalIsoDate(lastDay.date)}</span>
          </div>
        )}
      </div>
      {maxCount === 0 && (
        <figcaption className="text-sm text-ink-subtle">No requests in this period.</figcaption>
      )}
      {/* Hidden on a wrapper, not on the table: tables ignore the 1px height
          and overflow of sr-only, so the invisible rows would still stretch
          the page below the footer. */}
      <div className="sr-only">
        <table>
          <caption>Requests per day</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Requests</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date}>
                <td>{formatLocalIsoDate(day.date)}</td>
                <td>{day.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
