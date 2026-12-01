// Outils d'administration (à lancer sur votre PC avec OUTILS-ADMIN.bat).
// Utilise la clé "cle-firebase.json" (compte de service) : ne la partagez jamais.
//
//  1. Créer un compte administrateur (ou remettre un compte existant administrateur)
//  2. Changer le mot de passe d'un utilisateur
//  3. Lister les comptes de l'ERP

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const keyFile = path.join(root, "cle-firebase.json");
const LOGIN_DOMAIN = "kuvam.erp";
const COMPANY_ID = 1;

if (!fs.existsSync(keyFile)) {
  console.error("\n[ERREUR] Fichier cle-firebase.json introuvable dans le dossier de l'ERP.");
  console.error("Console Firebase > Paramètres du projet > Comptes de service > Générer une nouvelle clé privée,");
  console.error("puis renommez le fichier en cle-firebase.json et placez-le à côté de OUTILS-ADMIN.bat.\n");
  process.exit(1);
}

initializeApp({ credential: cert(JSON.parse(fs.readFileSync(keyFile, "utf8"))) });
const auth = getAuth();
const db = getFirestore();
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

const normalize = (u) => u.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, ".");
const toEmail = (u) => `${normalize(u)}@${LOGIN_DOMAIN}`;
const now = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Algiers", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
};

async function askUsername() {
  for (;;) {
    const u = normalize(await rl.question("Identifiant (ex. ghilas) : "));
    if (/^[a-z0-9][a-z0-9._-]{2,29}$/.test(u)) return u;
    console.log("  Identifiant invalide : 3 à 30 caractères, lettres, chiffres, point, tiret.");
  }
}
async function askPassword() {
  for (;;) {
    const p = await rl.question("Mot de passe (8 caractères minimum) : ");
    if (p.length >= 8) return p;
    console.log("  Trop court.");
  }
}
async function findUser(email) {
  try {
    return await auth.getUserByEmail(email);
  } catch (e) {
    if (e.code === "auth/user-not-found") return null;
    throw e;
  }
}

async function createAdmin() {
  const username = await askUsername();
  const name = (await rl.question(`Nom affiché [${username}] : `)).trim() || username;
  const password = await askPassword();
  const email = toEmail(username);
  let user = await findUser(email);
  if (user) {
    await auth.updateUser(user.uid, { password, displayName: name, disabled: false });
    console.log("  Compte existant : mot de passe mis à jour.");
  } else {
    user = await auth.createUser({ email, password, displayName: name });
    console.log("  Compte de connexion créé.");
  }
  await db.collection("members").doc(user.uid).set(
    { username, name, role: "ADMIN", company_id: COMPANY_ID, worker_id: null, active: true, created_at: now(), created_by: "outils-admin" },
    { merge: true },
  );
  console.log(`\n  OK : « ${username} » est administrateur de l'ERP.\n`);
}

async function resetPassword() {
  const username = await askUsername();
  const user = await findUser(toEmail(username));
  if (!user) return console.log(`\n  Aucun compte « ${username} ».\n`);
  await auth.updateUser(user.uid, { password: await askPassword() });
  console.log("\n  OK : mot de passe changé.\n");
}

async function list() {
  const snap = await db.collection("members").orderBy("username").get();
  if (snap.empty) return console.log("\n  Aucun compte pour l'instant.\n");
  console.log("");
  for (const d of snap.docs) {
    const m = d.data();
    console.log(`  - ${m.username.padEnd(20)} ${String(m.role).padEnd(14)} ${m.active ? "actif" : "DÉSACTIVÉ"}  (${m.name})`);
  }
  console.log("");
}

try {
  for (;;) {
    console.log("=== Outils d'administration — Kuvam ERP ===");
    console.log("  1. Créer un compte administrateur");
    console.log("  2. Changer le mot de passe d'un utilisateur");
    console.log("  3. Lister les comptes");
    console.log("  0. Quitter");
    const c = (await rl.question("Votre choix : ")).trim();
    if (c === "1") await createAdmin();
    else if (c === "2") await resetPassword();
    else if (c === "3") await list();
    else if (c === "0" || c === "") break;
  }
} catch (e) {
  console.error("\n[ERREUR]", e.message, "\n");
  process.exitCode = 1;
} finally {
  rl.close();
}
