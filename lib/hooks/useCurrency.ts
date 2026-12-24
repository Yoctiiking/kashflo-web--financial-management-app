import { useState, useEffect, useCallback } from "react";
import { useUserProfile } from "@/lib/providers/UserProfileProvider";
import { convertFromBase } from "@/lib/currencyConverter";

const CURRENCY_SYMBOLS: Record<string, string> = {
  CAD: "$ CA", USD: "$ US", EUR: "€", GBP: "£", CHF: "CHF", XOF: "FCFA"
};

export function getCurrencySymbol(currency: string): string {
  return CURRENCY_SYMBOLS[currency] || currency;
}

const RATE_RETRY_DELAYS_MS = [1500, 4000];

export function useCurrency() {
  const { profile } = useUserProfile();
  // Vient de l'écoute temps réel du profil : une lecture unique pouvait répondre « profil
  // absent » au chargement et laisser les montants en gris indéfiniment.
  const profileCurrency = profile ? profile.currency ?? "CAD" : null;
  const [currency, setCurrency] = useState("CAD");
  const [rate, setRate] = useState(1);
  const [ready, setReady] = useState(false);
  // Incrémenté pour relancer le chargement (retour du réseau) après un échec complet.
  const [reloadKey, setReloadKey] = useState(0);
  const [rateError, setRateError] = useState(false);

  useEffect(() => {
    if (!profileCurrency) return;
    let cancelled = false;

    const load = async () => {
      if (profileCurrency === "CAD") {
        setCurrency("CAD");
        setRate(1);
        setRateError(false);
        setReady(true);
        return;
      }

      // `currency` et `rate` ne sont publiés qu'ensemble, une fois le taux obtenu :
      // sinon une saisie faite entre-temps serait enregistrée avec la devise du profil
      // mais sans conversion (taux 1), et les totaux seraient faux par la suite.
      // En cas d'échec on ne se rabat JAMAIS sur 1 : `ready` reste faux, les écrans
      // affichent leur état de chargement et les enregistrements sont bloqués.
      setReady(false);
      for (let attempt = 0; attempt <= RATE_RETRY_DELAYS_MS.length; attempt++) {
        try {
          const converted = await convertFromBase(1, profileCurrency);
          if (cancelled) return;
          setCurrency(profileCurrency);
          setRate(converted);
          setRateError(false);
          setReady(true);
          return;
        } catch (err) {
          console.error("Erreur conversion devise:", err);
          const delay = RATE_RETRY_DELAYS_MS[attempt];
          if (delay === undefined || cancelled) break;
          await new Promise(resolve => setTimeout(resolve, delay));
          if (cancelled) return;
        }
      }
      if (!cancelled) setRateError(true);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [profileCurrency, reloadKey]);

  // Après un échec complet (réseau coupé), on retente dès que la connexion revient.
  useEffect(() => {
    if (!rateError) return;
    const retry = () => setReloadKey(k => k + 1);
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [rateError]);

  // Formate une valeur déjà exprimée dans `currency` (aucune conversion appliquée) —
  // exposé sous le nom formatAmount (totaux calculés avec sumDisplay/toDisplay) et
  // utilisé par formatCurrency (après conversion CAD → devise affichée).
  const formatRaw = useCallback((value: number) => {
    if (Math.abs(value) >= 1_000_000) {
      return new Intl.NumberFormat("fr-CA", {
        style: "currency",
        currency,
        notation: "compact",
        compactDisplay: "short",
        maximumFractionDigits: 3,
      }).format(value);
    }
    return new Intl.NumberFormat("fr-CA", { style: "currency", currency }).format(value);
  }, [currency]);

  const formatCurrency = useCallback((amount: number) => {
    return formatRaw(amount * rate);
  }, [formatRaw, rate]);

  // Montant saisi dans la devise affichée → CAD à stocker
  // Lève une erreur tant que le taux n'est pas chargé : enregistrer un montant converti
  // avec un taux provisoire de 1 corromprait les données (totaux faux ensuite).
  const toBase = useCallback((amount: number) => {
    if (!ready) throw new Error("RATE_NOT_READY");
    return amount / rate;
  }, [rate, ready]);

  // CAD stocké → montant numérique dans la devise affichée (pour pré-remplir un formulaire d'édition)
  const fromBase = useCallback((amount: number) => {
    return amount * rate;
  }, [rate]);

  // Valeur numérique d'un montant dans la devise affichée, sans dérive dans le temps : si
  // la devise active n'a pas changé depuis la saisie (originalCurrency === currency), c'est
  // originalAmount tel quel (pas de repassage par le taux du jour). Sinon, ou si les champs
  // d'origine sont absents (données anciennes), conversion depuis le montant CAD stocké.
  const toDisplay = useCallback((amount: number, originalAmount?: number, originalCurrency?: string) => {
    if (originalAmount !== undefined && originalCurrency !== undefined && originalCurrency === currency) {
      return originalAmount;
    }
    return amount * rate;
  }, [currency, rate]);

  // Total d'une liste dans la devise affichée. À utiliser pour TOUS les totaux : additionner
  // les montants CAD puis convertir ferait varier les totaux des mois passés avec le taux.
  // Arrondi au centime pour que les comparaisons à une limite ne butent pas sur les flottants.
  const sumDisplay = useCallback((items: { amount: number; originalAmount?: number; originalCurrency?: string }[]) => {
    const total = items.reduce((sum, i) => sum + toDisplay(i.amount, i.originalAmount, i.originalCurrency), 0);
    return Math.round(total * 100) / 100;
  }, [toDisplay]);

  const displayAmount = useCallback((amount: number, originalAmount?: number, originalCurrency?: string) => {
    return formatRaw(toDisplay(amount, originalAmount, originalCurrency));
  }, [formatRaw, toDisplay]);

  return { currency, formatCurrency, formatAmount: formatRaw, displayAmount, toDisplay, sumDisplay, toBase, fromBase, ready, rateError, symbol: getCurrencySymbol(currency) };
}