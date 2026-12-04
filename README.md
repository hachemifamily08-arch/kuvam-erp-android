> **Abandonné (04/12/2026)** : les applications Android (APK) et l'exécutable Windows ne sont plus publiés. L'ERP est utilisé uniquement comme site, avec /patron/ et /ouvrier/ installables depuis Chrome (PWA). Ce code est conservé pour mémoire.

# Kuvam ERP — applications Android

Deux applications Android qui ouvrent l'ERP de Kuvam Décorations en plein écran (Trusted Web Activity) :

| Application | Paquet | Page ouverte | Pour qui |
|---|---|---|---|
| **Kuvam Patron** | `dz.kuvam.patron` | https://kuvam-gestion-ff01d.web.app/patron/ | le patron : ventes, commandes, atelier en direct, argent, stock |
| **Kuvam Atelier** | `dz.kuvam.atelier` | https://kuvam-gestion-ff01d.web.app/ouvrier/ | les ouvriers : badge, pointage, planning du jour à cocher |

Les écrans viennent du site : chaque mise à jour du site arrive dans les applis sans les réinstaller.
Il faut Chrome sur le téléphone (présent sur presque tous les Android).

## Télécharger les APK
- https://kuvam-gestion-ff01d.web.app/apk/kuvam-patron.apk
- https://kuvam-gestion-ff01d.web.app/apk/kuvam-atelier.apk

Sur le téléphone : ouvrir le lien, accepter « Installer des applications inconnues » pour Chrome, puis Installer.

## Recompiler (Google Cloud Shell)
```bash
git clone https://github.com/hachemifamily08-arch/kuvam-erp-android ~/kuvam-erp-android   # ou git pull
cd ~/kuvam-erp-android && bash build-cloudshell.sh
cd ~/kuvam-erp && firebase deploy --only hosting --project kuvam-gestion-ff01d
```
Le script installe les outils Android et Gradle la première fois, crée la clé de signature dans `~/kuvam-keys`
(**jamais dans ce dépôt**, qui est public), compile, signe, copie les APK dans `~/kuvam-erp/public/apk/`
et écrit `/.well-known/assetlinks.json` (lien de confiance qui enlève la barre d'adresse).

**Important : gardez une copie du dossier `~/kuvam-keys`.** Sans la même clé, les téléphones refusent les mises à jour
et il faudrait désinstaller puis réinstaller les applis.
