import { Transaction } from "@/types";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export const exportTransactionsToCSV = (
    transactions: Transaction[],
    filename: string,
    toDisplay: (amount: number, originalAmount?: number, originalCurrency?: string) => number,
    currency: string
) => {
    const headers = ["Date", "Type", "Catégorie", "Description", "Montant", "Devise"];
    const rows = transactions.map(t => [
        format(t.date, "dd/MM/yyyy"),
        t.type === "income" ? "Revenu" : "Dépense",
        t.category,
        t.label,
        toDisplay(t.amount, t.originalAmount, t.originalCurrency).toFixed(2),
        currency
    ]);

    const csvContent = [
        headers.join(","),
        ...rows.map(row => row.map(cell => `"${cell.toString().replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob(["﻿" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${filename}.csv`;
    link.click();
    URL.revokeObjectURL(url);
};

export const exportTransactionsToPDF = (
    transactions: Transaction[],
    filename: string,
    monthLabel: string,
    formatAmount: (amount: number) => string, // montant déjà dans la devise affichée
    toDisplay: (amount: number, originalAmount?: number, originalCurrency?: string) => number,
    currency: string
) => {
    const doc = new jsPDF();

    doc.setFontSize(18);
    doc.text("Kash Flo — Transactions", 14, 20);
    doc.setFontSize(11);
    doc.setTextColor(100);
    doc.text(monthLabel, 14, 28);

    const total = (type: Transaction["type"]) => transactions
        .filter(t => t.type === type)
        .reduce((s, t) => s + toDisplay(t.amount, t.originalAmount, t.originalCurrency), 0);
    const totalIncome = total("income");
    const totalExpenses = total("expense");

    doc.setFontSize(10);
    doc.text(`Revenus : ${formatAmount(totalIncome)}`, 14, 36);
    doc.text(`Dépenses : ${formatAmount(totalExpenses)}`, 14, 42);
    doc.text(`Solde : ${formatAmount(totalIncome - totalExpenses)}`, 14, 48);

    const rows = transactions.map(t => [
        format(t.date, "dd/MM/yyyy"),
        t.type === "income" ? "Revenu" : "Dépense",
        t.category,
        t.label,
        toDisplay(t.amount, t.originalAmount, t.originalCurrency).toFixed(2),
        currency
    ]);

    autoTable(doc, {
        startY: 56,
        head: [["Date", "Type", "Catégorie", "Description", "Montant", "Devise"]],
        body: rows,
        headStyles: { fillColor: [16, 185, 129] },
        styles: { fontSize: 9 }
    });

    doc.save(`${filename}.pdf`);
};
