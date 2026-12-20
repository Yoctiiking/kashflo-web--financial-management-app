"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/lib/providers/AuthProvider";
import {
  scanInconsistentAmounts,
  applyAmountFixes,
  AmountScanResult
} from "@/lib/utils/repairAmounts";

type State =
  | { status: "idle" }
  | { status: "scanning" }
  | { status: "found"; result: AmountScanResult }
  | { status: "fixing"; result: AmountScanResult }
  | { status: "done"; count: number }
  | { status: "clean" }
  | { status: "error" };

export default function RepairAmountsCard() {
  const { user } = useAuth();
  const t = useTranslations("settings.repairAmounts");
  const [state, setState] = useState<State>({ status: "idle" });

  const handleScan = async () => {
    if (!user) return;
    setState({ status: "scanning" });
    try {
      const result = await scanInconsistentAmounts(user.uid);
      setState(result.fixes.length === 0 ? { status: "clean" } : { status: "found", result });
    } catch (err) {
      console.error(err);
      setState({ status: "error" });
    }
  };

  const handleFix = async () => {
    if (state.status !== "found") return;
    const { result } = state;
    setState({ status: "fixing", result });
    try {
      await applyAmountFixes(result.fixes);
      setState({ status: "done", count: result.fixes.length });
    } catch (err) {
      console.error(err);
      setState({ status: "error" });
    }
  };

  const busy = state.status === "scanning" || state.status === "fixing";

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-6">
      <h3 className="text-gray-900 dark:text-white font-semibold mb-1">{t("title")}</h3>
      <p className="text-gray-500 text-sm mb-4">{t("description")}</p>

      {(state.status === "found" || state.status === "fixing") && (
        <div className="mb-4 space-y-1">
          <p className="text-amber-600 dark:text-amber-400 text-sm">
            {t("found", { count: state.result.fixes.length })}
          </p>
          <p className="text-gray-500 text-xs">
            {t("detail", {
              transactions: state.result.counts.transactions,
              budgets: state.result.counts.budgets,
              recurrences: state.result.counts.recurrences
            })}
          </p>
        </div>
      )}

      {state.status === "clean" && (
        <p className="text-emerald-600 dark:text-emerald-400 text-sm mb-4">✅ {t("none")}</p>
      )}
      {state.status === "done" && (
        <p className="text-emerald-600 dark:text-emerald-400 text-sm mb-4">✅ {t("success", { count: state.count })}</p>
      )}
      {state.status === "error" && (
        <p className="text-red-600 dark:text-red-400 text-sm mb-4">{t("error")}</p>
      )}

      {state.status === "found" || state.status === "fixing" ? (
        <button
          onClick={handleFix}
          disabled={busy}
          className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-gray-900 dark:text-white font-medium py-3 rounded-xl transition-colors"
        >
          {state.status === "fixing" ? t("fixing") : t("fixButton")}
        </button>
      ) : (
        <button
          onClick={handleScan}
          disabled={busy}
          className="w-full bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 text-gray-900 dark:text-white font-medium py-3 rounded-xl transition-colors"
        >
          {state.status === "scanning" ? t("scanning") : t("scanButton")}
        </button>
      )}
    </div>
  );
}
