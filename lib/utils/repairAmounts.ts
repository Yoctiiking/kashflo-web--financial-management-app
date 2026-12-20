import { collection, doc, getDocs, writeBatch, DocumentReference } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { convertFromBase } from "@/lib/currencyConverter";

// Les montants sont stockés en CAD (`amount` / `limit`) et, en parallèle, tels que saisis
// (`originalAmount` + `originalCurrency`). Les lignes de transaction affichent le montant
// saisi, les totaux recalculent depuis le montant CAD. Quand un enregistrement a eu lieu
// alors que le taux de change n'était pas chargé (taux provisoire de 1), le montant CAD
// contient en réalité le montant saisi non converti : les deux champs se contredisent et
// les totaux explosent (ex. 50 000 FCFA enregistrés comme 50 000 CAD ≈ 21 M FCFA).
//
// Un écart de quelques % entre le taux du jour et celui de la saisie est normal. On ne
// considère donc comme corrompu qu'un montant qui s'écarte de plus d'un facteur 2 de la
// valeur attendue. Limite assumée : pour une devise proche de la parité avec le CAD
// (USD, EUR…), l'erreur est elle-même sous ce seuil, donc non détectée — et sans effet
// notable. Pour le franc CFA (~1 CAD = 400+ XOF) elle est massive et détectée.
const BASE_CURRENCY = "CAD";
const MAX_DEVIATION = 2;
const BATCH_LIMIT = 400;

type Kind = "transactions" | "budgets" | "recurrences";

const TARGETS: { kind: Kind; field: "amount" | "limit" }[] = [
  { kind: "transactions", field: "amount" },
  { kind: "budgets", field: "limit" },
  { kind: "recurrences", field: "amount" }
];

export interface AmountFix {
  kind: Kind;
  field: "amount" | "limit";
  ref: DocumentReference;
  from: number;
  to: number;
}

export interface AmountScanResult {
  fixes: AmountFix[];
  counts: Record<Kind, number>;
}

export function isInconsistentAmount(stored: number, expected: number): boolean {
  if (!Number.isFinite(stored) || !Number.isFinite(expected) || expected <= 0) return false;
  const ratio = stored / expected;
  return ratio > MAX_DEVIATION || ratio < 1 / MAX_DEVIATION;
}

export async function scanInconsistentAmounts(userId: string): Promise<AmountScanResult> {
  const rates = new Map<string, number>();
  const rateFor = async (currency: string) => {
    const known = rates.get(currency);
    if (known !== undefined) return known;
    const rate = await convertFromBase(1, currency); // lève si le taux est indisponible
    rates.set(currency, rate);
    return rate;
  };

  const fixes: AmountFix[] = [];
  const counts: Record<Kind, number> = { transactions: 0, budgets: 0, recurrences: 0 };

  for (const { kind, field } of TARGETS) {
    const snapshot = await getDocs(collection(db, "users", userId, kind));
    for (const d of snapshot.docs) {
      const data = d.data();
      const stored = data[field];
      const originalAmount = data.originalAmount;
      const originalCurrency = data.originalCurrency;
      if (
        typeof stored !== "number" ||
        typeof originalAmount !== "number" ||
        typeof originalCurrency !== "string" ||
        originalCurrency === BASE_CURRENCY ||
        originalAmount <= 0
      ) {
        continue;
      }

      const expected = originalAmount / (await rateFor(originalCurrency));
      if (isInconsistentAmount(stored, expected)) {
        fixes.push({ kind, field, ref: doc(db, "users", userId, kind, d.id), from: stored, to: expected });
        counts[kind]++;
      }
    }
  }

  return { fixes, counts };
}

export async function applyAmountFixes(fixes: AmountFix[]): Promise<void> {
  for (let i = 0; i < fixes.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    fixes.slice(i, i + BATCH_LIMIT).forEach(fix => batch.update(fix.ref, { [fix.field]: fix.to }));
    await batch.commit();
  }
}
