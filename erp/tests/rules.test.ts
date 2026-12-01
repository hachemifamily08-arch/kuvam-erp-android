// Vérifications statiques du fichier firestore.rules.
// La compilation réelle est faite par la console Firebase au moment de la publication.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
const code = rules.replace(/\/\/.*$/gm, "");

function listFrom(fn: string): string[] {
  const m = new RegExp(`function ${fn}\\(\\)\\s*\\{\\s*return\\s*\\[([^\\]]*)\\]`).exec(code);
  if (!m) throw new Error(`fonction ${fn} introuvable`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

// Toutes les collections trouvées dans l'export Firestore du 27/11/2026
const EXISTING = [
  "attendance", "bom_hardware", "clients", "companies", "counters", "devices", "invoice_lines", "invoices",
  "materials", "order_items", "orders", "process_steps", "products", "sale_items", "sales", "stock_moves",
  "tasks", "users", "workers", "workstations",
];

describe("règles de sécurité", () => {
  it("accolades, parenthèses et crochets équilibrés", () => {
    for (const [o, c] of [["{", "}"], ["(", ")"], ["[", "]"]]) {
      expect(code.split(o).length).toBe(code.split(c).length);
    }
  });

  it("aucune condition vide (if suivi directement de ||)", () => {
    expect(code).not.toMatch(/if\s*\|\|/);
  });

  it("l'application de pointage garde exactement ses accès du 26/11/2026", () => {
    expect(code).toMatch(/function pointageLegacy\(\)\s*\{\s*return true;\s*\}/);
    expect(code).toMatch(/allow read: if pointageLegacy\(\) && signedIn\(\) && col in \['companies', 'workers', 'devices', 'attendance'\]/);
    expect(code).toMatch(/col == 'devices'/);
    expect(code).toMatch(/col == 'attendance' && request\.resource\.data\.keys\(\)\.hasOnly\(\s*\['company_id', 'worker_id', 'date', 'check_in', 'check_out', 'source'\]\)/);
  });

  it("rien n'est ouvert sans condition", () => {
    expect(code).not.toMatch(/allow [a-z, ]+:\s*if true/);
  });

  it("l'ancienne table des mots de passe n'est jamais lisible", () => {
    expect(code).toMatch(/match \/users\/\{id\}\s*\{\s*allow read, write: if false;/);
  });

  it("chaque collection existante a une règle", () => {
    const covered = new Set([...listFrom("legacyCollections"), ...listFrom("articles"), "users", "stock_moves", "orders", "invoices", "invoice_lines"]);
    for (const c of EXISTING) expect(covered.has(c), c).toBe(true);
  });

  it("salaires et coûts réservés à l'administration et à la comptabilité", () => {
    expect(code).toMatch(/'worker_pay': finance\(\)/);
    expect(code).toMatch(/'product_costs': finance\(\)/);
    expect(code).toMatch(/function finance\(\)\s*\{\s*return \['ADMIN', 'COMPTABILITE'\]/);
  });

  it("journaux et avoirs jamais modifiables", () => {
    expect(code).toMatch(/match \/audit_log\/\{id\}[\s\S]*?allow update, delete: if false;/);
    expect(code).toMatch(/match \/stock_moves\/\{id\}[\s\S]*?allow update, delete: if false;/);
    expect(listFrom("creditNotes").sort()).toEqual(["credit_note_lines", "credit_notes"]);
  });
});
