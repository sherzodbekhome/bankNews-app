# Frontendni lokal statik server orqali ochish (faqat 127.0.0.1, API yo'q).
$port = 3000
$python = Join-Path $PSScriptRoot "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $python)) { $python = "python" }
Write-Host "Frontend: http://127.0.0.1:$port/frontend/" -ForegroundColor Green
Start-Process "http://127.0.0.1:$port/frontend/"
& $python (Join-Path $PSScriptRoot "local_server.py") --port $port
