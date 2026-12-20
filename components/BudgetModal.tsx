"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { addBudget, updateBudget, getBudgets } from "@/lib/firebase/firestore";
import { Budget, BudgetPeriod } from "@/types";
import { DEFAULT_EXPENSE_CATEGORIES } from "@/lib/categories";
import { useCurrency } from "@/lib/hooks/useCurrency";
import { useUserProfile } from "@/lib/providers/UserProfileProvider";
import CategorySelect from "@/components/CategorySelect";
import { getBudgetLimitForMonth, hasMonthLimit, monthLimitKey } from "@/lib/utils/budgetLimit";
import { getDateFnsLocale } from "@/lib/utils/months";
import { useLanguage } from "@/lib/providers/LanguageProvider";
import { format } from "date-fns";
import { X } from "lucide-react";

interface Props {
  groupId: string;
  budget?: Budget; // si fourni, mode édition
  // Mois consulté lors de l'ouverture (month = index JS, 0 = janvier). S'il est fourni en
  // édition, on peut choisir de ne modifier la limite que pour ce mois.
  month?: { year: number; month: number };
  onClose: () => void;
  onSuccess: () => void;
}

type LimitScope = "all" | "month";

export default function BudgetModal({ groupId, budget, month, onClose, onSuccess }: Props) {
  const { profile } = useUserProfile();
  const t = useTranslations("budgetModal");
  const tCommonErrors = useTranslations("common.errors");
  const tPeriod = useTranslations("common.period");
  const [period, setPeriod] = useState<BudgetPeriod>(budget?.period || "monthly");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { symbol, currency, toBase, fromBase, ready } = useCurrency();
  const [category, setCategory] = useState(budget?.category || "");
  const categories = profile?.expenseCategories ?? DEFAULT_EXPENSE_CATEGORIES;

  // Montant à pré-remplir : la valeur d'origine telle que saisie si la devise active
  // n'a pas changé depuis (pas de dérive) ; sinon reconversion CAD habituelle.
  const prefillAmount = (base: number, originalAmount?: number, originalCurrency?: string) =>
    originalAmount !== undefined && originalCurrency !== undefined && originalCurrency === currency
      ? originalAmount
      : fromBase(base);

  const { language } = useLanguage();
  const isEditing = !!budget;
  const canScopeToMonth = isEditing && !!month;
  // Si le mois consulté a déjà sa propre limite, c'est celle qu'on voit et qu'on modifie.
  const [scope, setScope] = useState<LimitScope>(
    budget && month && hasMonthLimit(budget, month.year, month.month) ? "month" : "all"
  );

  // Limite affichée dans le champ selon la portée : celle du mois consulté, ou la limite
  // par défaut du budget (celle des mois sans limite propre).
  const limitSource = (sc: LimitScope) =>
    budget && month && sc === "month"
      ? getBudgetLimitForMonth(budget, month.year, month.month)
      : budget && { limit: budget.limit, originalAmount: budget.originalAmount, originalCurrency: budget.originalCurrency };

  const prefillFor = (sc: LimitScope) => {
    const src = limitSource(sc);
    return src ? prefillAmount(src.limit, src.originalAmount, src.originalCurrency).toFixed(2) : "";
  };

  const [limit, setLimit] = useState(ready ? prefillFor(scope) : "");

  useEffect(() => {
    if (budget && ready) {
      setLimit(prefillFor(scope));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, budget, fromBase, currency, scope]);

  const handleSubmit = async () => {
    if (!category || !limit) {
      setError(t("errors.required"));
      return;
    }
    if (isNaN(parseFloat(limit)) || parseFloat(limit) <= 0) {
      setError(t("errors.invalidAmount"));
      return;
    }

    if (!ready) {
      setError(tCommonErrors("rateNotReady"));
      return;
    }

    setLoading(true);
    setError("");

    try {
      // Un seul budget par catégorie : deux budgets sur la même catégorie s'affichent en
      // double avec le même "dépensé". À l'édition, on ne vérifie que si la catégorie
      // change, pour ne pas empêcher de corriger un doublon déjà existant.
      if (!isEditing || category !== budget.category) {
        const existing = await getBudgets(groupId);
        if (existing.some(b => b.category === category && b.id !== budget?.id)) {
          setError(t("errors.duplicate"));
          return;
        }
      }

      if (isEditing && month && scope === "month") {
        // Limite propre à ce mois : la limite par défaut du budget reste inchangée.
        await updateBudget(groupId, budget.id, {
          category,
          limit: budget.limit,
          period,
          monthOverride: {
            key: monthLimitKey(month.year, month.month),
            value: { limit: toBase(parseFloat(limit)), originalAmount: parseFloat(limit), originalCurrency: currency }
          }
        });
      } else if (isEditing) {
        const currentPrefill = prefillAmount(budget.limit, budget.originalAmount, budget.originalCurrency);
        const amountChanged = parseFloat(limit) !== parseFloat(currentPrefill.toFixed(2));

        await updateBudget(groupId, budget.id, {
          category,
          limit: toBase(parseFloat(limit)),
          period,
          ...(amountChanged && { originalAmount: parseFloat(limit), originalCurrency: currency }),
          // "Tous les mois" : le mois consulté suit désormais la limite par défaut, sinon
          // il continuerait d'afficher son ancienne limite propre malgré la saisie.
          ...(month && hasMonthLimit(budget, month.year, month.month) && {
            monthOverride: { key: monthLimitKey(month.year, month.month), value: null }
          })
        });
      } else {
        await addBudget(groupId, {
          category,
          limit: toBase(parseFloat(limit)),
          period,
          originalAmount: parseFloat(limit),
          originalCurrency: currency
        });
      }
      onSuccess();
      onClose();
    } catch (err) {
      console.error(err);
      setError(isEditing ? t("errors.updateFailed") : t("errors.createFailed"));
    } finally {
      setLoading(false);
    }
  };

  const periodLabel = {
    daily: tPeriod("daily"),
    weekly: tPeriod("weekly"),
    monthly: tPeriod("monthly")
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between p-6 pb-4 shrink-0">
          <h2 className="text-gray-900 dark:text-white font-semibold text-lg">
            {isEditing ? t("editTitle") : t("newTitle")}
          </h2>
          <button onClick={onClose} className="text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"><X className="w-5 h-5" strokeWidth={2} /></button>
        </div>

        <div className="overflow-y-auto flex-1 px-6 pb-6 space-y-4">
          {/* Catégorie */}
          <CategorySelect categories={categories} value={category} onChange={setCategory} />

          {/* Limite */}
          <div>
            <label className="block text-sm text-gray-600 dark:text-gray-400 mb-1.5">{t("limitLabel", { symbol })}</label>
            <input
              type="number"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              className="w-full bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-xl px-4 py-3 text-gray-900 dark:text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500 transition-colors"
              placeholder="0.00"
              min="0"
              step="0.01"
            />
          </div>

          {/* Portée de la limite (édition depuis un mois consulté) */}
          {canScopeToMonth && month && (
            <div>
              <label className="block text-sm text-gray-600 dark:text-gray-400 mb-1.5">{t("scopeLabel")}</label>
              <div className="flex bg-gray-100 dark:bg-gray-800 rounded-xl p-1">
                {(["all", "month"] as LimitScope[]).map(sc => (
                  <button
                    key={sc}
                    onClick={() => setScope(sc)}
                    className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${scope === sc
                      ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                      : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
                      }`}
                  >
                    {sc === "all"
                      ? t("scopeAll")
                      : t("scopeMonth", { month: format(new Date(month.year, month.month), "MMMM yyyy", { locale: getDateFnsLocale(language) }) })}
                  </button>
                ))}
              </div>
              <p className="text-gray-500 text-xs mt-1.5">{scope === "all" ? t("scopeAllHint") : t("scopeMonthHint")}</p>
            </div>
          )}

          {/* Période */}
          <div>
            <label className="block text-sm text-gray-600 dark:text-gray-400 mb-1.5">{t("periodLabel")}</label>
            <div className="flex bg-gray-100 dark:bg-gray-800 rounded-xl p-1">
              {(["daily", "weekly", "monthly"] as BudgetPeriod[]).map(p => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${period === p
                    ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                    : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
                    }`}
                >
                  {periodLabel[p]}
                </button>
              ))}
            </div>
          </div>

          {error && <p className="text-red-600 dark:text-red-400 text-sm">{error}</p>}

          <button
            onClick={handleSubmit}
            disabled={loading || !ready}
            className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-gray-900 dark:text-white font-medium py-3 rounded-xl transition-colors"
          >
            {loading ? "..." : isEditing ? t("save") : t("create")}
          </button>
        </div>
      </div>
    </div>
  );
}