@echo off

echo Installing packages...

cd src/client/
npm i
cd /d %~dp0
cd src/server/
npm i