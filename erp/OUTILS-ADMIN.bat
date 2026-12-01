@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js n'est pas installe. Installez la version LTS depuis https://nodejs.org puis relancez.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installation des composants ^(premiere fois seulement, quelques minutes^)...
  call npm install
)
node scripts\outils-admin.mjs
pause
