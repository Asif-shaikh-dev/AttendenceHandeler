@echo off
REM ============================================================================
REM Stop All Flask Instances
REM Save this as: stop_servers.bat
REM ============================================================================

echo Stopping all Flask instances...

REM Kill all Python processes running on ports 5001, 5002, 5003
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5001" ^| findstr "LISTENING"') do taskkill /F /PID %%a 2>nul
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5002" ^| findstr "LISTENING"') do taskkill /F /PID %%a 2>nul
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5003" ^| findstr "LISTENING"') do taskkill /F /PID %%a 2>nul

echo.
echo All Flask instances stopped.
pause