@echo off
REM ============================================================================
REM Start 3 Flask Instances for Load Balancing
REM Save this as: start_servers.bat
REM ============================================================================

echo ============================================================
echo   STARTING FACE RECOGNITION API - 3 INSTANCES
echo ============================================================
echo.

REM Set window title and start instance 1
start "Flask Instance 1 - Port 5001" cmd /k "python app.py 5001"
echo [1/3] Started Instance 1 on port 5001
timeout /t 3 /nobreak >nul

REM Start instance 2
start "Flask Instance 2 - Port 5002" cmd /k "python app.py 5002"
echo [2/3] Started Instance 2 on port 5002
timeout /t 3 /nobreak >nul

REM Start instance 3
start "Flask Instance 3 - Port 5003" cmd /k "python app.py 5003"
echo [3/3] Started Instance 3 on port 5003
timeout /t 2 /nobreak >nul

echo.
echo ============================================================
echo   ALL 3 INSTANCES STARTED SUCCESSFULLY!
echo ============================================================
echo.
echo   Instance 1: http://localhost:5001
echo   Instance 2: http://localhost:5002
echo   Instance 3: http://localhost:5003
echo.
echo   NGINX Load Balancer: http://localhost
echo.
echo   Press any key to stop all servers...
echo ============================================================
pause >nul

REM Stop all instances when user presses a key
taskkill /FI "WINDOWTITLE eq Flask Instance*" /F
echo.
echo All instances stopped.
pause