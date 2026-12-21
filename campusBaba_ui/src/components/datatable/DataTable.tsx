"use client";
import React, { useState } from "react";
import {
    useReactTable,
    getCoreRowModel,
    getSortedRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    flexRender,
    ColumnDef,
    SortingState,
    type Table as TanstackTable,
} from "@tanstack/react-table";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { ChevronUp, ChevronDown, ChevronsUpDown, FileText, Download, Copy, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface DataTableProps<T> {
    data: T[];
    columns: ColumnDef<T, unknown>[];
    title?: string;
    searchable?: boolean;
    pageSize?: number;
    exportFilename?: string;
}

type Grid = { headers: string[]; rows: string[][] };

/** Values exactly as the table computes them (accessorKey and accessorFn columns alike). */
function gridOf<T>(table: TanstackTable<T>): Grid {
    const cols = table.getAllLeafColumns().filter((c) => c.id !== "actions" && c.id !== "select");
    const headers = cols.map((c) => (typeof c.columnDef.header === "string" ? c.columnDef.header : c.id));
    const rows = table.getFilteredRowModel().rows.map((r) =>
        cols.map((c) => {
            const v = r.getValue(c.id);
            if (v === null || v === undefined) return "";
            if (v instanceof Date) return v.toISOString().slice(0, 10);
            return typeof v === "object" ? JSON.stringify(v) : String(v);
        })
    );
    return { headers, rows };
}

/** Spreadsheet-safe cell: neutralises formula prefixes (CSV injection) and escapes quotes. */
function csvCell(v: string) {
    const t = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

function exportCSV(grid: Grid, filename: string) {
    const csv = [grid.headers, ...grid.rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function exportPDF(grid: Grid, filename: string, title: string) {
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(14);
    doc.text(title, 14, 15);
    doc.setFontSize(9);
    doc.setTextColor(110);
    doc.text(`Generated ${new Date().toLocaleString()}`, 14, 21);
    autoTable(doc, { head: [grid.headers], body: grid.rows, startY: 26, styles: { fontSize: 8.5, cellPadding: 2 }, headStyles: { fillColor: [30, 41, 59] }, alternateRowStyles: { fillColor: [246, 247, 251] } });
    doc.save(`${filename}.pdf`);
}

async function copyToClipboard(grid: Grid, onDone: () => void) {
    const text = [grid.headers, ...grid.rows].map((r) => r.join("\t")).join("\n");
    await navigator.clipboard.writeText(text);
    onDone();
}

export function DataTable<T>({
    data,
    columns,
    title = "Table",
    searchable = true,
    pageSize,
    exportFilename = "export",
}: DataTableProps<T>) {
    const { prefs } = usePreferences();
    const [sorting, setSorting] = useState<SortingState>([]);
    const [globalFilter, setGlobalFilter] = useState("");
    const [copied, setCopied] = useState(false);
    const [currentPageSize, setCurrentPageSize] = useState<number>(pageSize ?? prefs.tablePageSize ?? 20);

    const table = useReactTable({
        data,
        columns,
        state: { sorting, globalFilter },
        onSortingChange: setSorting,
        onGlobalFilterChange: setGlobalFilter,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
        initialState: { pagination: { pageSize: currentPageSize } },
    });


    return (
        <div className="overflow-hidden rounded-xl border bg-card shadow-[var(--shadow-card)]">
            {/* Toolbar */}
            <div className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">{title}</h3>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular">{table.getFilteredRowModel().rows.length}</span>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    {searchable && (
                        <div className="relative">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                            <Input placeholder="Search…" value={globalFilter} onChange={(e) => setGlobalFilter(e.target.value)} className="h-8 w-full pl-8 text-xs sm:w-56" aria-label={`Search ${title}`} />
                        </div>
                    )}
                    <div className="flex items-center gap-1.5">
                        <Button variant="outline" size="sm" className="h-8" onClick={() => copyToClipboard(gridOf(table), () => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
                            <Copy className="size-3.5" /> {copied ? "Copied" : "Copy"}
                        </Button>
                        <Button variant="outline" size="sm" className="h-8" onClick={() => exportCSV(gridOf(table), exportFilename)}>
                            <Download className="size-3.5" /> CSV
                        </Button>
                        <Button variant="outline" size="sm" className="h-8" onClick={() => exportPDF(gridOf(table), exportFilename, title)}>
                            <FileText className="size-3.5" /> PDF
                        </Button>
                    </div>
                </div>
            </div>

            {/* Mobile card view */}
            <div className="sm:hidden divide-y divide-border">
                {table.getRowModel().rows.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground text-sm">No records found</div>
                ) : (
                    table.getRowModel().rows.map((row) => (
                        <div key={row.id} className="p-4 space-y-2">
                            {row.getVisibleCells().filter((cell) => cell.column.id !== "actions").map((cell) => {
                                const hdr = cell.column.columnDef.header;
                                const label = typeof hdr === "string" ? hdr : cell.column.id;
                                return (
                                    <div key={cell.id} className="flex items-start justify-between gap-3 text-sm">
                                        <span className="font-medium text-muted-foreground shrink-0 min-w-22.5">{label}</span>
                                        <span className="text-right text-foreground break-all">
                                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                        </span>
                                    </div>
                                );
                            })}
                            {row.getVisibleCells().filter((cell) => cell.column.id === "actions").map((cell) => (
                                <div key={cell.id} className="pt-2 border-t border-border flex justify-end">
                                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                </div>
                            ))}
                        </div>
                    ))
                )}
            </div>

            {/* Desktop table view */}
            <div className="hidden sm:block overflow-x-auto">
                <table className="dt-table">
                    <thead>
                        {table.getHeaderGroups().map((hg) => (
                            <tr key={hg.id}>
                                {hg.headers.map((header) => (
                                    <th key={header.id} onClick={header.column.getToggleSortingHandler()} className={cn(header.column.getCanSort() && "cursor-pointer select-none")}>
                                        <span className="inline-flex items-center gap-1">
                                            {flexRender(header.column.columnDef.header, header.getContext())}
                                            {header.column.getCanSort() && (
                                                header.column.getIsSorted() === "asc" ? <ChevronUp size={13} /> :
                                                    header.column.getIsSorted() === "desc" ? <ChevronDown size={13} /> :
                                                        <ChevronsUpDown size={13} className="opacity-40" />
                                            )}
                                        </span>
                                    </th>
                                ))}
                            </tr>
                        ))}
                    </thead>
                    <tbody>
                        {table.getRowModel().rows.length === 0 ? (
                            <tr>
                                <td colSpan={columns.length} className="py-12 text-center">
                                    <p className="text-sm font-medium">{globalFilter ? "No matches" : "No records yet"}</p>
                                    <p className="mt-1 text-xs text-muted-foreground">{globalFilter ? "Try a different search." : "Records appear here as they are added."}</p>
                                </td>
                            </tr>
                        ) : (
                            table.getRowModel().rows.map((row) => (
                                <tr key={row.id}>
                                    {row.getVisibleCells().map((cell) => (
                                        <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                                    ))}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-4 py-3 border-t border-border text-sm text-muted-foreground">
                <div className="flex items-center gap-2">
                    <span>Rows per page:</span>
                    <select
                        value={currentPageSize === Infinity ? "all" : currentPageSize}
                        onChange={e => {
                            const val = e.target.value;
                            const size = val === "all" ? Infinity : Number(val);
                            setCurrentPageSize(size);
                            table.setPageSize(size === Infinity ? Math.max(table.getFilteredRowModel().rows.length, 1) : size);
                            table.setPageIndex(0);
                        }}
                        className="h-7 rounded-md border border-border bg-card text-xs px-2 outline-none cursor-pointer"
                    >
                        {[10, 20, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
                        <option value="all">All</option>
                    </select>
                </div>
                <div className="flex items-center justify-between sm:justify-end sm:gap-4">
                    <span>
                        {table.getFilteredRowModel().rows.length} record{table.getFilteredRowModel().rows.length !== 1 && "s"}
                        {currentPageSize !== Infinity && (
                            <> &middot; Page {table.getState().pagination.pageIndex + 1} of {table.getPageCount()}</>
                        )}
                    </span>
                    <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage() || currentPageSize === Infinity}>
                            <ChevronLeft size={15} />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => table.nextPage()} disabled={!table.getCanNextPage() || currentPageSize === Infinity}>
                            <ChevronRight size={15} />
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
}
