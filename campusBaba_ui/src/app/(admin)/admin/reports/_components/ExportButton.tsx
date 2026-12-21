"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ExportButtonProps {
    data: Record<string, unknown>[];
    filename: string;
}

/** Spreadsheet-safe cell: neutralises formula prefixes (CSV injection) and escapes quotes. */
function cell(v: unknown): string {
    const s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "object" ? JSON.stringify(v) : String(v);
    const t = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** Exports report rows as UTF-8 CSV (opens in Excel and Google Sheets, Bangla included). No third-party parser involved. */
export function ExportButton({ data, filename }: ExportButtonProps) {
    const handleExport = () => {
        const headers = Array.from(new Set(data.flatMap((r) => Object.keys(r))));
        const csv = [headers.map(cell).join(","), ...data.map((r) => headers.map((h) => cell(r[h])).join(","))].join("\r\n");
        const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = `${filename}_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
    };

    return (
        <Button variant="outline" size="sm" onClick={handleExport} className="gap-2" disabled={!data.length}>
            <Download className="size-3.5" /> Export
        </Button>
    );
}
