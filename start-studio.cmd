@echo off
cd /d "%~dp0"
echo Starting Plato's Garden local preview ^& Private Admin Studio...
node scripts\serve.mjs --open
pause
