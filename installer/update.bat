@echo off
setlocal
rem UNC не делаем текущей папкой: pushd занял бы букву диска.
set "LOG=%~dp0update-log.txt"
set "SRC=%~dp0extension"
set "PS1=%TEMP%\2tsl-update.ps1"
echo 2TSL update>"%LOG%"
echo folder: %~dp0>>"%LOG%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$here = '%~dp0'.TrimEnd('\'); net use | ForEach-Object { if ($_ -match '([A-Z]):\s+(\\\\.+)$') { $remote = $Matches[2].TrimEnd('\'); if ($remote -eq $here) { & net.exe use ($Matches[1] + ':') /delete /y | Out-Null; Write-Output ('unmap ' + $Matches[1] + ':') } } }" >>"%LOG%" 2>&1
echo.>>"%LOG%"
if not exist "%SRC%\manifest.json" (
  echo No extension folder next to update.bat>>"%LOG%"
  set "ERR=1"
  goto :show
)
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-Content -LiteralPath '%~f0' -Encoding UTF8 | Where-Object { $_.StartsWith('#PS1 ') } | ForEach-Object { $_.Substring(5) } | Set-Content -LiteralPath $env:TEMP\2tsl-update.ps1 -Encoding UTF8" >>"%LOG%" 2>&1
if errorlevel 1 (
  echo Failed to prepare updater>>"%LOG%"
  set "ERR=1"
  goto :show
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%PS1%" -Source "%SRC%" >>"%LOG%" 2>&1
set "ERR=%ERRORLEVEL%"
echo.>>"%LOG%"
echo exit %ERR%>>"%LOG%"
:show
echo.
type "%LOG%"
echo.
echo Press any key to close. Same text is in update-log.txt
pause
exit /b %ERR%
