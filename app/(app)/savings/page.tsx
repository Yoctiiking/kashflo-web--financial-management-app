"use client";

import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@/lib/providers/AuthProvider";
import { useTranslations } from "next-intl";
import { getSavingsGoals, deleteSavingsGoal, addToSavingsGoal } from "@/lib/firebase/firestore";
import { SavingsGoal } from "@/types";
import SavingsGoalModal from "@/components/SavingsGoalModal";
import { useCurrency } from "@/lib/hooks/useCurrency";
import { convertFromBase } from "@/lib/currencyConverter";
import CurrencyValue from "@/components/CurrencyValue";
import { format } from "date-fns";
import { getDateFnsLocale } from "@/lib/utils/months";
import { useLanguage } from "@/lib/providers/LanguageProvider";
import { useConfirm } from "@/lib/providers/ConfirmProvider";
import { Pencil, X, PartyPopper } from "lucide-react";

export default function SavingsPage() {
  const { user } = useAuth();
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [addAmount, setAddAmount] = useState("");
  const confirm = useConfirm();
  const t = useTranslations("savings");
  const { language } = useLanguage();
  const dateLocale = getDateFnsLocale(language);

  const { formatAmount, displayAmount, toDisplay, ready, toBase, currency } = useCurrency();

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      const data = await getSavingsGoals(user.uid);
      setGoals(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDelete = async (goalId: string) => {
  if (!user) return;
  const ok = await confirm({
    title: t("deleteConfirm.title"),
    message: t("deleteConfirm.message"),
    confirmLabel: t("deleteConfirm.confirm"),
    danger: true
  });
  if (!ok) return;
  try {
    await deleteSavingsGoal(user.uid, goalId);
    await loadData();
  } catch (err) {
    console.error(err);
  }
};

  const handleAddAmount = async (goalId: string) => {
  // Taux de change non chargé : toBase() refuserait de convertir (voir useCurrency).
  if (!user || !addAmount || !ready) return;
  const amount = parseFloat(addAmount);
  if (isNaN(amount) || amount <= 0) return;
  try {
    const goal = goals.find(g => g.id === goalId);
    // Le montant d'origine doit suivre chaque ajout, même fait dans une autre devise :
    // sinon l'ajout disparaît de l'écran au retour dans la devise d'origine, puis est
    // définitivement écrasé par l'ajout suivant.
    let originalDelta: number | undefined;
    if (goal?.originalCurrentAmount !== undefined && goal.originalCurrentCurrency) {
      originalDelta = goal.originalCurrentCurrency === currency
        ? amount
        : await convertFromBase(toBase(amount), goal.originalCurrentCurrency);
    }

    await addToSavingsGoal(user.uid, goalId, toBase(amount), originalDelta);
    setAddingTo(null);
    setAddAmount("");
    await loadData();
  } catch (err) {
    console.error(err);
  }
};

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">{t("title")}</h2>
          <p className="text-gray-600 dark:text-gray-400 mt-1 text-sm">{t("goalCount", { count: goals.length })}</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="hidden sm:block bg-emerald-500 hover:bg-emerald-400 text-gray-900 dark:text-white font-medium px-4 py-2.5 rounded-xl transition-colors"
        >
          {t("new")}
        </button>
      </div>

      {goals.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-12 text-center">
          <p className="text-gray-500 mb-2">{t("emptyTitle")}</p>
          <p className="text-gray-400 dark:text-gray-600 text-sm">{t("emptyDescription")}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {goals.map(goal => {
            const currentValue = toDisplay(goal.currentAmount, goal.originalCurrentAmount, goal.originalCurrentCurrency);
            const targetValue = toDisplay(goal.targetAmount, goal.originalTargetAmount, goal.originalTargetCurrency);
            const percentage = Math.min((currentValue / targetValue) * 100, 100);
            const isComplete = currentValue >= targetValue;
            const remaining = targetValue - currentValue;

            return (
              <div key={goal.id} className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-6">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <p className="text-gray-900 dark:text-white font-semibold">{goal.name}</p>
                    {goal.targetDate && (
                      <p className="text-gray-500 text-xs mt-0.5">
                        {t("targetDate", { date: format(goal.targetDate, "d MMM yyyy", { locale: dateLocale }) })}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setEditingGoal(goal)}
                      className="text-gray-400 dark:text-gray-600 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                    >
                      <Pencil className="w-4 h-4" strokeWidth={2} />
                    </button>
                    <button
                      onClick={() => handleDelete(goal.id)}
                      className="text-gray-400 dark:text-gray-600 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                    >
                      <X className="w-4 h-4" strokeWidth={2} />
                    </button>
                  </div>
                </div>

                <div className="mb-3">
                  <div className="flex justify-between text-sm mb-1.5">
                    <CurrencyValue amount={goal.currentAmount} ready={ready} formatCurrency={(amt) => displayAmount(amt, goal.originalCurrentAmount, goal.originalCurrentCurrency)} className={isComplete ? "text-emerald-600 dark:text-emerald-400" : "text-gray-700 dark:text-gray-300"} />
                    <CurrencyValue amount={goal.targetAmount} ready={ready} formatCurrency={(amt) => displayAmount(amt, goal.originalTargetAmount, goal.originalTargetCurrency)} className="text-gray-500" />
                  </div>
                  <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-2">
                    <div
                      className={`h-2 rounded-full transition-all ${isComplete ? "bg-emerald-500" : "bg-blue-500"}`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>

                <p className={`text-xs mb-3 ${isComplete ? "text-emerald-600 dark:text-emerald-400" : "text-gray-500"}`}>
                  {isComplete
                    ? <><PartyPopper className="w-3.5 h-3.5 inline -mt-0.5 mr-1" strokeWidth={2} />{t("complete")}</>
                    : <><CurrencyValue amount={remaining} ready={ready} formatCurrency={formatAmount} /> {t("remainingPercent", { percent: Math.round(percentage) })}</>
                  }
                </p>

                {addingTo === goal.id ? (
                  <div className="space-y-2">
                    <input
                      type="number"
                      value={addAmount}
                      onChange={(e) => setAddAmount(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") handleAddAmount(goal.id); if (e.key === "Escape") { setAddingTo(null); setAddAmount(""); } }}
                      className="w-full bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-xl px-3 py-2.5 text-gray-900 dark:text-white text-sm placeholder-gray-500 focus:outline-none focus:border-emerald-500 transition-colors"
                      placeholder={t("addAmountPlaceholder")}
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleAddAmount(goal.id)}
                        className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-gray-900 dark:text-white text-sm font-medium py-2 rounded-xl transition-colors"
                      >
                        {t("confirm")}
                      </button>
                      <button
                        onClick={() => { setAddingTo(null); setAddAmount(""); }}
                        className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-400 text-sm py-2 rounded-xl transition-colors"
                      >
                        {t("cancel")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setAddingTo(goal.id)}
                    className="w-full bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-emerald-600 dark:text-emerald-400 text-sm font-medium py-2 rounded-xl transition-colors"
                  >
                    {t("addAmount")}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* FAB mobile */}
      <button
        onClick={() => setShowModal(true)}
        className="sm:hidden fixed bottom-24 right-4 w-14 h-14 bg-emerald-500 hover:bg-emerald-400 text-gray-900 dark:text-white text-2xl font-light rounded-full shadow-lg shadow-emerald-500/30 transition-colors z-40 flex items-center justify-center"
      >
        +
      </button>

      {showModal && user && (
        <SavingsGoalModal
          groupId={user.uid}
          onClose={() => setShowModal(false)}
          onSuccess={loadData}
        />
      )}

      {editingGoal && user && (
        <SavingsGoalModal
          groupId={user.uid}
          goal={editingGoal}
          onClose={() => setEditingGoal(null)}
          onSuccess={loadData}
        />
      )}
    </div>
  );
}