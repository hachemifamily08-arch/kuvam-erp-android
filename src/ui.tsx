// Petits éléments d'interface réutilisés partout.

import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({ variant = "primary", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) {
  const v = {
    primary: "bg-stone-900 text-white hover:bg-stone-700",
    secondary: "bg-white text-stone-900 ring-1 ring-stone-300 hover:bg-stone-50",
    ghost: "text-stone-700 hover:bg-stone-200",
    danger: "bg-red-600 text-white hover:bg-red-700",
  }[variant];
  return <button {...p} className={cx("inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:opacity-50", v, className)} />;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-stone-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-stone-500">{hint}</span>}
    </label>
  );
}

const inputCls = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-200";
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(inputCls, p.className)} />;

export function Alert({ tone = "danger", children }: { tone?: "danger" | "info"; children: ReactNode }) {
  return <div role="alert" className={cx("rounded-lg px-4 py-3 text-sm", tone === "danger" ? "bg-red-50 text-red-800 ring-1 ring-red-200" : "bg-amber-50 text-amber-900 ring-1 ring-amber-200")}>{children}</div>;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-xl bg-white p-4 shadow-sm ring-1 ring-stone-200", className)}>{children}</div>;
}

export function PageTitle({ title, action, sub }: { title: string; action?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-xl font-bold text-stone-900">{title}</h1>{sub && <p className="text-sm text-stone-500">{sub}</p>}</div>
      {action}
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cx("max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl", wide ? "sm:max-w-3xl" : "sm:max-w-lg")} role="dialog" aria-modal="true" aria-label={title}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-xl text-stone-500 hover:bg-stone-100" aria-label="Fermer">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

const STATUS_TONE: Record<string, string> = {
  Nouvelle: "bg-sky-100 text-sky-800", Confirmée: "bg-indigo-100 text-indigo-800", "En fabrication": "bg-amber-100 text-amber-900",
  Prête: "bg-emerald-100 text-emerald-800", Livrée: "bg-stone-200 text-stone-700", Annulée: "bg-red-100 text-red-700",
  Expédiée: "bg-violet-100 text-violet-800", Injoignable: "bg-orange-100 text-orange-800", Retournée: "bg-red-100 text-red-700", Échouée: "bg-red-100 text-red-700",
};
export const Badge = ({ status }: { status: string }) => <span className={cx("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", STATUS_TONE[status] ?? "bg-stone-100 text-stone-700")}>{status}</span>;

export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl bg-white p-6 text-center text-sm text-stone-500 ring-1 ring-stone-200">{children}</p>;
export const Loading = () => <p className="py-8 text-center text-sm text-stone-500">Chargement…</p>;
