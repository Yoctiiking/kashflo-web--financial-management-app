import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "./firebase/config";

const CACHE_DURATION_MS = 24 * 60 * 60 * 1000; // 24h
const BASE_CURRENCY = "CAD"; // devise pivot — celle dans laquelle tout est stocké

interface RatesDoc {
  rates: Record<string, number>;
  updatedAt: number;
}

async function getRatesFromFirestore(): Promise<Record<string, number>> {
  const ref = doc(db, "system", "exchangeRates");

  let cached: RatesDoc | null = null;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) cached = snap.data() as RatesDoc;
  } catch (err) {
    console.error("Lecture du cache des taux impossible:", err);
  }

  if (cached && Date.now() - cached.updatedAt <= CACHE_DURATION_MS) {
    return cached.rates;
  }

  // Taux absents ou expirés — on rafraîchit depuis l'API
  try {
    const response = await fetch(`https://open.er-api.com/v6/latest/${BASE_CURRENCY}`);
    const apiData = await response.json();

    if (apiData.result === "success") {
      // L'écriture du cache est un bonus : si elle échoue (règles Firestore, réseau),
      // les taux fraîchement récupérés restent valides pour cet appel.
      try {
        const newDoc: RatesDoc = { rates: apiData.rates, updatedAt: Date.now() };
        await setDoc(ref, newDoc);
      } catch (err) {
        console.error("Écriture du cache des taux impossible:", err);
      }
      return apiData.rates;
    }
  } catch (err) {
    console.error("Récupération des taux de change impossible:", err);
  }

  // API injoignable : un cache périmé vaut mieux que pas de taux
  if (cached) return cached.rates;

  throw new Error("Impossible de récupérer les taux de change");
}

// Lève une erreur plutôt que de renvoyer `amount` tel quel quand le taux est inconnu :
// un repli silencieux sur 1 ferait enregistrer des montants non convertis en base CAD.
export async function convertFromBase(amount: number, to: string): Promise<number> {
  if (to === BASE_CURRENCY) return amount;
  const rates = await getRatesFromFirestore();
  const rate = rates[to];
  if (!rate) throw new Error(`Taux de change introuvable pour ${to}`);
  return amount * rate;
}
