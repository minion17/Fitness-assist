# One-click start: database, API server, auto-reconnecting tunnel, bot.
# Anything already running is left alone, so double-clicking start.bat twice is safe.
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
# start.bat may live on the Desktop: without this `python -m backend.seed.import_data` ran from there, failed to find
# the module, and the catalog stayed as it was at first install (29 exercises) while everything else started fine
Set-Location $root
$py = Join-Path $root '.venv\Scripts\python.exe'
$pgBin = 'C:\pgsql\bin'
$pgData = 'C:\pgsql\data'

function Running($pattern) {
    Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='powershell.exe'" |
        Where-Object { $_.CommandLine -like "*$pattern*" -and $_.ProcessId -ne $PID }
}

function Open-Window($title, $command) {
    # no-quickedit: a stray click must not freeze the window ("Выбрать" mode)
    $cmd = "`$host.UI.RawUI.WindowTitle = '$title'; Set-Location '$root'; . '$root\scripts\no-quickedit.ps1'; $command"
    Start-Process powershell -WorkingDirectory $root -ArgumentList '-NoExit', '-ExecutionPolicy', 'Bypass', '-Command', $cmd
}

Write-Host "== Nextly: запуск ==" -ForegroundColor Cyan

# Developer mode (DEV_AUTH=1 in .env): no bot, no tunnel; the app opens in the browser at localhost with a test account
$devMode = (Test-Path (Join-Path $root '.env')) -and ((Get-Content (Join-Path $root '.env')) -match '^\s*DEV_AUTH\s*=\s*(1|true)\s*$')
if ($devMode) { Write-Host "Режим разработчика (DEV_AUTH=1): без бота и туннеля" -ForegroundColor Yellow }

if (-not (Test-Path $py)) { throw "Нет .venv — сначала запустите update.bat" }
if (-not (Test-Path (Join-Path $root 'frontend\dist\index.html'))) { throw "Интерфейс не собран — сначала запустите update.bat" }

# 1. Database
& "$pgBin\pg_ctl.exe" -D $pgData status | Out-Null  # status exits at once, no child process
if ($LASTEXITCODE -ne 0) {
    Write-Host "База данных: запускаю..."
    # Not `& pg_ctl ... | Out-Null`: postgres inherits the pipe and the script would wait forever.
    $p = Start-Process "$pgBin\pg_ctl.exe" -ArgumentList '-D', $pgData, '-l', 'C:\pgsql\log.txt', '-w', 'start' `
        -WindowStyle Hidden -PassThru
    $null = $p.Handle  # Windows PowerShell 5 quirk: without this ExitCode stays empty
    $p.WaitForExit()
    if ($p.ExitCode -ne 0) { throw "База данных не запустилась, см. C:\pgsql\log.txt" }
} else { Write-Host "База данных: уже работает" }

# 1b. Reference data from content/ (idempotent: only new rows are added)
Write-Host "Данные (продукты, упражнения, программы):"
& $py -m backend.seed.import_data
if ($LASTEXITCODE -ne 0) { Write-Host "  ИМПОРТ НЕ УДАЛСЯ — новые продукты и упражнения не добавлены, см. сообщение выше. Остальное запускаю." -ForegroundColor Red }

# 2. API server + Mini App
if (Running 'uvicorn backend.api.main') { Write-Host "Сервер: уже работает" }
else {
    Write-Host "Сервер: запускаю (окно 'FA сервер')"
    Open-Window 'FA сервер' "& '$py' -m uvicorn backend.api.main:app --host 127.0.0.1 --port 8000"
}

if ($devMode) {
    Write-Host ""
    Write-Host "Готово. Открой в браузере: http://localhost:8000/?dev=1" -ForegroundColor Green
    Write-Host "(?dev=2 — второй тестовый пользователь; данные только на этом компьютере.)"
    Write-Host "Остановить — закрыть окно 'FA сервер'."
    return
}

# 3. Tunnel (rewrites WEBAPP_URL in .env on every reconnect)
if (Running 'tunnel.ps1') { Write-Host "Туннель: уже работает" }
else {
    Write-Host "Туннель: запускаю (окно 'FA туннель')"
    Open-Window 'FA туннель' "& '$root\scripts\tunnel.ps1'"
}

# 4. Bot (reads WEBAPP_URL from .env on every /start)
if (Running 'backend.bot.main') { Write-Host "Бот: уже работает" }
else {
    Write-Host "Бот: запускаю (окно 'FA бот')"
    Open-Window 'FA бот' "& '$py' -m backend.bot.main"
}

Write-Host ""
Write-Host "Готово. Через ~10 секунд отправьте боту /start." -ForegroundColor Green
Write-Host "Остановить всё — закрыть окна 'FA сервер', 'FA туннель', 'FA бот'."
