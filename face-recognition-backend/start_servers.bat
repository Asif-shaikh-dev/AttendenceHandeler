@echo off
REM ============================================================
REM  Start 3 Waitress Server Instances (Production Grade) (this file is start_servers.bat)
REM ============================================================

echo ============================================================
echo   STARTING PRODUCTION FACE RECOGNITION API - 3 INSTANCES
echo ============================================================
echo.

REM Kill any existing Python processes on these ports
echo Cleaning up existing processes...
for /f "tokens=5" %%a in ('netstat -aon ^| find ":5001" ^| find "LISTENING"') do taskkill /F /PID %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| find ":5002" ^| find "LISTENING"') do taskkill /F /PID %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| find ":5003" ^| find "LISTENING"') do taskkill /F /PID %%a >nul 2>&1
timeout /t 2 /nobreak >nul

REM Start servers using Waitress
echo [1/3] Starting Instance 1 on port 5001...
start "Face API Server 1" /MIN python run_server_waitress.py 5001
timeout /t 3 /nobreak >nul

echo [2/3] Starting Instance 2 on port 5002...
start "Face API Server 2" /MIN python run_server_waitress.py 5002
timeout /t 3 /nobreak >nul

echo [3/3] Starting Instance 3 on port 5003...
start "Face API Server 3" /MIN python run_server_waitress.py 5003
timeout /t 3 /nobreak >nul

echo.
echo ============================================================
echo   ALL 3 INSTANCES STARTED SUCCESSFULLY!
echo ============================================================
echo   Instance 1: http://localhost:5001
echo   Instance 2: http://localhost:5002
echo   Instance 3: http://localhost:5003
echo   NGINX Load Balancer: http://localhost
echo   Press any key to stop all servers...
echo ============================================================
echo.

pause >nul

REM Stop all servers
echo.
echo Stopping all servers...
taskkill /F /FI "WINDOWTITLE eq Face API Server*" >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| find ":5001" ^| find "LISTENING"') do taskkill /F /PID %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| find ":5002" ^| find "LISTENING"') do taskkill /F /PID %%a >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| find ":5003" ^| find "LISTENING"') do taskkill /F /PID %%a >nul 2>&1

echo All servers stopped.
timeout /t 2 /nobreak >nul