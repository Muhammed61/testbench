@echo off
chcp 65001 >nul
title TestBench - Gelistirme
cd /d "%~dp0"
echo.
echo  TESTBENCH - gelistirme surumu
echo  Pil, disk gibi bilgilerin tamami icin bu dosyaya sag tiklayip "Yonetici olarak calistir" deyin.
echo  Bu pencereyi kapatirsaniz program da kapanir.
echo.
call npx electron-vite dev --watch
