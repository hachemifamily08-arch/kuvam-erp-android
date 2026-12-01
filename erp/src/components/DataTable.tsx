// Tableau générique : recherche, tri par colonne, pagination, ligne cliquable.

import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import { downloadCsv } from "../domain/csv";
import { cn, Input, Spinner } from "./ui";
import { norm } from "../domain/business";

export interface Column<T> {
  key: string;
  header: string;
  /** Contenu de la cellule. */
  cell: (row: T) => ReactNode;
  /** Valeur utilisée pour le tri et la recherche. */
  value?: (row: T) => string | number | null | undefined;
  align?: "left" | "right" | "center";
  className?: string;
  /** Masquée sur téléphone. */
  hideOnMobile?: boolean;
}

export function DataTable<T extends { id: string }>({
  rows, columns, loading, empty = "Aucun élément.", onRowClick, searchPlaceholder = "Rechercher…",
  pageSize = 25, toolbar, initialSort, exportName,
}: {
  rows: T[];
  columns: Column<T>[];
  loading?: boolean;
  empty?: string;
  onRowClick?: (row: T) => void;
  searchPlaceholder?: string;
  pageSize?: number;
  toolbar?: ReactNode;
  initialSort?: { key: string; dir: "asc" | "desc" };
  /** Nom du fichier CSV exporté (bouton « Exporter » affiché si renseigné). */
  exportName?: string;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState(initialSort ?? { key: columns[0]?.key ?? "", dir: "asc" as const });
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const q = norm(query);
    let out = rows;
    if (q) {
      out = rows.filter((r) => columns.some((c) => norm(c.value ? c.value(r) : "").includes(q)));
    }
    const col = columns.find((c) => c.key === sort.key);
    if (col?.value) {
      const v = col.value;
      out = [...out].sort((a, b) => {
        const x = v(a), y = v(b);
        if (x === y) return 0;
        if (x === null || x === undefined || x === "") return 1;
        if (y === null || y === undefined || y === "") return -1;
        const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "fr", { numeric: true });
        return sort.dir === "asc" ? r : -r;
      });
    }
    return out;
  }, [rows, columns, query, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * pageSize, current * pageSize + pageSize);

  const toggleSort = (key: string) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden />
          <Input value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder={searchPlaceholder} className="pl-9" aria-label="Rechercher" />
        </div>
        {toolbar}
        <span className="ml-auto text-xs text-stone-500">{filtered.length} élément{filtered.length > 1 ? "s" : ""}</span>
        {exportName && filtered.length > 0 && (
          <button type="button" onClick={() => downloadCsv(exportName, columns.filter((c) => c.value && c.header).map((c) => c.header), filtered.map((r) => columns.filter((c) => c.value && c.header).map((c) => c.value!(r))))}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800" title="Exporter vers Excel (CSV)">
            <Download className="h-4 w-4" aria-hidden />Exporter
          </button>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500 dark:bg-stone-800/50">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={cn("px-3 py-2.5 font-medium", c.align === "right" && "text-right", c.align === "center" && "text-center", c.hideOnMobile && "hidden md:table-cell")}>
                  {c.value ? (
                    <button className="inline-flex items-center gap-1 uppercase hover:text-stone-800 dark:hover:text-stone-200" onClick={() => toggleSort(c.key)}>
                      {c.header}
                      {sort.key === c.key && (sort.dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </button>
                  ) : c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 ? (
              <tr><td colSpan={columns.length}><Spinner /></td></tr>
            ) : visible.length === 0 ? (
              <tr><td colSpan={columns.length} className="px-3 py-10 text-center text-stone-500">{query ? "Aucun résultat." : empty}</td></tr>
            ) : (
              visible.map((r) => (
                <tr
                  key={r.id}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  className={cn("border-t border-stone-100 dark:border-stone-800", onRowClick && "cursor-pointer hover:bg-amber-50/60 dark:hover:bg-stone-800/60")}
                >
                  {columns.map((c) => (
                    <td key={c.key} className={cn("px-3 py-2.5 align-middle", c.align === "right" && "text-right tabular-nums", c.align === "center" && "text-center", c.hideOnMobile && "hidden md:table-cell", c.className)}>
                      {c.cell(r)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-sm">
          <button className="rounded p-1 disabled:opacity-30" disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Page précédente"><ChevronLeft className="h-4 w-4" /></button>
          <span>Page {current + 1} / {pages}</span>
          <button className="rounded p-1 disabled:opacity-30" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} aria-label="Page suivante"><ChevronRight className="h-4 w-4" /></button>
        </div>
      )}
    </div>
  );
}
