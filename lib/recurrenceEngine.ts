import { Recurrence, RecurrenceFrequency } from "@/types";
import { collection, doc, runTransaction, serverTimestamp, Timestamp } from "firebase/firestore";
import { db } from "./firebase/config";

// Firestore limite une transaction à 500 écritures (dont la mise à jour de la récurrence)
const MAX_PER_TRANSACTION = 400;

// Avance de `months` mois en visant `anchorDay`, borné au dernier jour du mois obtenu
// (31 janvier → 28 février → 31 mars). setMonth() seul déborderait sur le mois suivant.
const addMonths = (date: Date, months: number, anchorDay: number): Date => {
  const next = new Date(date);
  next.setDate(1);
  next.setMonth(next.getMonth() + months);
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(anchorDay, lastDay));
  return next;
};

// Calcule la prochaine date selon la fréquence
export const getNextOccurrence = (
  date: Date,
  frequency: RecurrenceFrequency,
  customDays?: number,
  anchorDay: number = date.getDate()
): Date => {
  const next = new Date(date);

  switch (frequency) {
    case "daily":
      next.setDate(next.getDate() + 1);
      break;
    case "weekly":
      next.setDate(next.getDate() + 7);
      break;
    case "monthly":
      return addMonths(date, 1, anchorDay);
    case "yearly":
      return addMonths(date, 12, anchorDay);
    case "custom":
      next.setDate(next.getDate() + (customDays ?? 1));
      break;
    default:
      throw new Error(`Unknown frequency: ${frequency}`);
  }

  return next;
};

// Génère les échéances manquantes d'une récurrence. Lecture, créations et avancement de
// nextOccurrence se font dans la même transaction Firestore : deux onglets (ou une
// génération interrompue) ne peuvent pas créer deux fois la même échéance.
export const processRecurrence = async (
  groupId: string,
  recurrenceId: string,
  addedBy: string
): Promise<number> => {
  const recurrenceRef = doc(db, "users", groupId, "recurrences", recurrenceId);
  const transactionsRef = collection(db, "users", groupId, "transactions");

  const today = new Date();
  today.setHours(23, 59, 59, 999); // fin de journée

  let total = 0;
  let batchCount = 0;

  do {
    batchCount = await runTransaction(db, async (tx) => {
      const snap = await tx.get(recurrenceRef);
      const data = snap.data();
      if (!data?.isActive) return 0;

      let next = (data.nextOccurrence as Timestamp).toDate();
      const anchorDay: number = data.anchorDay ?? next.getDate();
      let count = 0;

      while (next <= today && count < MAX_PER_TRANSACTION) {
        tx.set(doc(transactionsRef), {
          amount: data.amount,
          type: data.type,
          category: data.category,
          label: data.label,
          date: Timestamp.fromDate(next),
          addedBy,
          recurrenceId,
          // Absents sur les anciennes récurrences : Firestore refuse la valeur undefined
          ...(data.originalAmount !== undefined && { originalAmount: data.originalAmount }),
          ...(data.originalCurrency !== undefined && { originalCurrency: data.originalCurrency }),
          createdAt: serverTimestamp()
        });
        next = getNextOccurrence(next, data.frequency, data.customDays, anchorDay);
        count++;
      }

      if (count > 0) {
        tx.update(recurrenceRef, { nextOccurrence: Timestamp.fromDate(next), anchorDay });
      }
      return count;
    });
    total += batchCount;
  } while (batchCount === MAX_PER_TRANSACTION);

  return total;
};

// Traite toutes les récurrences d'un groupe ; retourne le nombre de transactions créées
export const processAllRecurrences = async (
  groupId: string,
  recurrences: Recurrence[],
  addedBy: string
) => {
  const pending = recurrences.filter(r => r.isActive && r.nextOccurrence <= new Date());
  const counts = await Promise.all(pending.map(r => processRecurrence(groupId, r.id, addedBy)));
  return counts.reduce((sum, c) => sum + c, 0);
};
