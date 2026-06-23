@echo off
REM ============================================================
REM  Universal 3D Renderer - launcher
REM  Starts a local web server and opens the renderer in your
REM  default browser. (ES modules require http://, not file://)
REM ============================================================
setlocal
cd /d "%~dp0"

set PORT=8000

echo.
echo   Universal 3D Renderer
echo   ---------------------
echo   Starting local server on http://localhost:%PORT%
echo   Close this window to stop the server.
echo.

REM Open the browser after a short delay (server starts below).
start "" "http://localhost:%PORT%/index.html"

REM Prefer Python; fall back to Node if needed.
where python >nul 2>&1
if %errorlevel%==0 (
    python -m http.server %PORT%
    goto :eof
)

where py >nul 2>&1
if %errorlevel%==0 (
    py -m http.server %PORT%
    goto :eof
)

where npx >nul 2>&1
if %errorlevel%==0 (
    npx --yes http-server -p %PORT% -c-1
    goto :eof
)

echo No Python or Node found. Please install Python from https://python.org
pause
