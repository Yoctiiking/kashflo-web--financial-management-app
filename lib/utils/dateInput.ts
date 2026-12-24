// Date ↔ valeur d'un <input type="date"> en heure LOCALE. toISOString() convertit en UTC :
// il recule d'un jour à l'est de Greenwich et donne « demain » le soir en Amérique.
export const toDateInputValue = (date: Date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
