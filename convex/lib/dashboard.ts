import { LOAN_STATUSES, type LoanStatus, type ToolCategory } from "./constants";
import { addDays, countDaysInclusive } from "./dates";

// What the overview needs from a loan: the admin's local day it was requested
// on, its dates and outcome, and its tool's category (null if the tool is gone).
export type DashboardLoan = {
  requestedDate: string;
  startDate: string;
  endDate: string;
  status: LoanStatus;
  returnRating?: number;
  category: ToolCategory | null;
};

export type LoanSummary = {
  windowStart: string;
  requestCount: number;
  averageLoanDays: number | null;
  approvalRate: number | null;
  averageReturnRating: number | null;
  requestsPerDay: { date: string; count: number }[];
  loansByCategory: { category: ToolCategory; count: number }[];
  loansByStatus: { status: LoanStatus; count: number }[];
};

// Loans that actually went out to a borrower.
const LENT_STATUSES: readonly LoanStatus[] = ["approved", "returned"];

function average(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
}

// Pure so every rule can be tested without a database; the query only fetches
// the rows and maps them to DashboardLoan.
export function summarizeLoans(
  loans: DashboardLoan[],
  today: string,
  windowDays: number,
): LoanSummary {
  const windowStart = addDays(today, -(windowDays - 1));
  const inWindow = loans.filter(
    (loan) => loan.requestedDate >= windowStart && loan.requestedDate <= today,
  );

  const requestsByDay = new Map<string, number>();
  const categoryCounts = new Map<ToolCategory, number>();
  const statusCounts = new Map<LoanStatus, number>();
  for (const loan of inWindow) {
    requestsByDay.set(loan.requestedDate, (requestsByDay.get(loan.requestedDate) ?? 0) + 1);
    statusCounts.set(loan.status, (statusCounts.get(loan.status) ?? 0) + 1);
    if (loan.category !== null) {
      categoryCounts.set(loan.category, (categoryCounts.get(loan.category) ?? 0) + 1);
    }
  }

  const lent = inWindow.filter((loan) => LENT_STATUSES.includes(loan.status));
  // Cancelled and pending requests never reached a lender's decision.
  const decidedCount = lent.length + (statusCounts.get("declined") ?? 0);
  const ratings = inWindow.flatMap((loan) =>
    loan.returnRating === undefined ? [] : [loan.returnRating],
  );

  return {
    windowStart,
    requestCount: inWindow.length,
    averageLoanDays: average(lent.map((loan) => countDaysInclusive(loan.startDate, loan.endDate))),
    approvalRate: decidedCount === 0 ? null : lent.length / decidedCount,
    averageReturnRating: average(ratings),
    requestsPerDay: Array.from({ length: windowDays }, (_, index) => {
      const date = addDays(windowStart, index);
      return { date, count: requestsByDay.get(date) ?? 0 };
    }),
    loansByCategory: [...categoryCounts]
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count),
    loansByStatus: LOAN_STATUSES.map((status) => ({
      status,
      count: statusCounts.get(status) ?? 0,
    })),
  };
}
