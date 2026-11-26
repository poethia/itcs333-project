@echo off
setlocal
cd /d "%~dp0"
set "PROJECT_PHP="
if exist "C:\xampp9\php\php.exe" set "PROJECT_PHP=C:\xampp9\php\php.exe"
if not defined PROJECT_PHP if exist "C:\xampp\php\php.exe" set "PROJECT_PHP=C:\xampp\php\php.exe"
if not defined PROJECT_PHP for /f "delims=" %%P in ('where php 2^>nul') do if not defined PROJECT_PHP set "PROJECT_PHP=%%P"
if not defined PROJECT_PHP (
  echo PHP not found. See M1_M3_MERGE_GUIDE_AR.md.
  pause
  exit /b 1
)
if exist tests\.active_modules (
  echo A module selection file already exists. It will not be overwritten.
  echo Rename or remove tests\.active_modules after reviewing it, then try again.
  pause
  exit /b 1
)
>tests\.active_modules echo m1_auth=real
>>tests\.active_modules echo m2_catalog=stub
>>tests\.active_modules echo m3_cart=real
>>tests\.active_modules echo m4_orders=stub
>>tests\.active_modules echo m5_admin=stub
set "DB_DRIVER=sqlite"
set "DB_PATH=%~dp0m1_m3_demo.sqlite"
echo LOCAL TESTING: accounts and cart real, other modules use instructor stubs.
echo Open http://localhost:8002/auth/register.html
 echo After sign-in, open http://localhost:8002/cart/index.html
 echo Close this window after testing. Before final team testing, remove tests\.active_modules.
"%PROJECT_PHP%" -S localhost:8002 -t public public/api.php
if exist tests\.active_modules del tests\.active_modules
pause
