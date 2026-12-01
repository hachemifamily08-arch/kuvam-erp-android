@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   Publication de Kuvam ERP sur Firebase
echo ============================================

where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js n'est pas installe. Installez la version LTS depuis https://nodejs.org puis relancez.
  pause
  exit /b 1
)
if not exist .env (
  echo [ERREUR] Fichier .env manquant. Voir LISEZ-MOI.txt, etape 2.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installation des composants ^(premiere fois seulement, quelques minutes^)...
  call npm install
  if errorlevel 1 goto erreur
)

echo.
echo 1/3 Verification et tests...
call npm test
if errorlevel 1 goto erreur

echo.
echo 2/3 Construction de l'application...
call npm run build
if errorlevel 1 goto erreur

echo.
echo 3/3 Connexion a Firebase et publication (application + regles de securite)...
call npx firebase login
call npx firebase deploy --only hosting,firestore:rules --project kuvam-gestion-ff01d
if errorlevel 1 goto erreur

echo.
echo Termine. Adresse de l'ERP : https://kuvam-gestion-ff01d.web.app
pause
exit /b 0

:erreur
echo.
echo [ERREUR] La publication a echoue. Rien n'a ete modifie en ligne si l'erreur est survenue avant l'etape 3.
echo Copiez le message ci-dessus et envoyez-le a Claude.
pause
exit /b 1
