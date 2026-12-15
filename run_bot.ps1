# Backend (API + bot) ni lokal ishga tushirish. Sozlamalar: backend/.env (README ga qarang).
# WEBHOOK_URL bo'sh bo'lsa bot polling rejimida ishlaydi; BOT_TOKEN bo'lmasa — faqat API.
Set-Location (Join-Path $PSScriptRoot "backend")
$env:PYTHONIOENCODING = "utf-8"
$python = Join-Path $PSScriptRoot "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $python)) { $python = "python" }
Write-Host "Backend ishga tushirilmoqda: http://127.0.0.1:8080/health" -ForegroundColor Green
& $python -m telegram_bot.bot
