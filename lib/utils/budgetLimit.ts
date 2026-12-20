import { Budget, BudgetMonthLimit } from "@/types";

// Clé d'un mois dans Budget.monthlyLimits — `month` est l'index JS (0 = janvier).
export const monthLimitKey = (year: number, month: number) =>
  `${year}_${String(month + 1).padStart(2, "0")}`;

export const hasMonthLimit = (budget: Budget, year: number, month: number): boolean =>
  !!budget.monthlyLimits?.[monthLimitKey(year, month)];

// Limite applicable au mois consulté : celle propre à ce mois si elle existe, sinon la
// limite par défaut du budget.
export const getBudgetLimitForMonth = (budget: Budget, year: number, month: number): BudgetMonthLimit =>
  budget.monthlyLimits?.[monthLimitKey(year, month)] ?? {
    limit: budget.limit,
    originalAmount: budget.originalAmount,
    originalCurrency: budget.originalCurrency
  };
