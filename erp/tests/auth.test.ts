import { describe, expect, it } from "vitest";
import { canAccess, canSeeCosts, canSeePay, canSeeSalePrices, LEGACY_ROLE, MODULE_ACCESS, ROLES } from "../src/auth/roles";
import { emailToUsername, normalizeUsername, passwordError, usernameError, usernameToEmail } from "../src/auth/username";
import { NAV_ITEMS } from "../src/layout/navigation";

describe("identifiants de connexion", () => {
  it("transforme l'identifiant en adresse interne", () => {
    expect(usernameToEmail("Ghilas")).toBe("ghilas@kuvam.erp");
    expect(usernameToEmail("  Riad Sakri ")).toBe("riad.sakri@kuvam.erp");
    expect(normalizeUsername("Kénza")).toBe("kenza");
    expect(emailToUsername("kenza@kuvam.erp")).toBe("kenza");
  });
  it("valide identifiant et mot de passe", () => {
    expect(usernameError("gh")).not.toBeNull();
    expect(usernameError("ghilas")).toBeNull();
    expect(usernameError("abc/def")).not.toBeNull();
    expect(passwordError("1234567")).not.toBeNull();
    expect(passwordError("12345678")).toBeNull();
  });
});

describe("droits par rôle", () => {
  it("chaque module du menu a une règle d'accès", () => {
    for (const item of NAV_ITEMS) expect(MODULE_ACCESS[item.key]).toBeDefined();
  });
  it("l'administrateur voit tout", () => {
    for (const item of NAV_ITEMS) expect(canAccess("ADMIN", item.key)).toBe(true);
  });
  it("seul l'administrateur voit les paramètres", () => {
    for (const r of ROLES) expect(canAccess(r, "parametres")).toBe(r === "ADMIN");
  });
  it("l'atelier ne voit ni factures, ni paiements, ni coûts, ni salaires, ni prix", () => {
    expect(canAccess("ATELIER", "factures")).toBe(false);
    expect(canAccess("ATELIER", "paiements")).toBe(false);
    expect(canAccess("ATELIER", "fabrication")).toBe(true);
    expect(canSeeCosts("ATELIER")).toBe(false);
    expect(canSeePay("ATELIER")).toBe(false);
    expect(canSeeSalePrices("ATELIER")).toBe(false);
  });
  it("coûts et salaires réservés à l'administration et à la comptabilité", () => {
    for (const r of ROLES) {
      expect(canSeeCosts(r)).toBe(r === "ADMIN" || r === "COMPTABILITE");
      expect(canSeePay(r)).toBe(r === "ADMIN" || r === "COMPTABILITE");
    }
  });
  it("sans rôle, aucun accès", () => {
    expect(canAccess(null, "dashboard")).toBe(false);
  });
  it("les rôles de l'ancien système ont une correspondance", () => {
    expect(LEGACY_ROLE.responsable).toBe("ADMIN");
    expect(LEGACY_ROLE.employe).toBe("ATELIER");
  });
});
