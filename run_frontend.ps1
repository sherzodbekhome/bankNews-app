# Frontendni lokal statik server orqali ochish (faqat 127.0.0.1, API yo'q).
$port = 3000
$url = "http://127.0.0.1:$port/frontend/"
$python = Join-Path $PSScriptRoot "backend\.venv\Scripts\python.exe"
Write-Host "Frontend: $url" -ForegroundColor Green
Start-Process $url
if (Test-Path $python) {
  & $python (Join-Path $PSScriptRoot "local_server.py") --port $port
  exit $LASTEXITCODE
}
if (Get-Command python -ErrorAction SilentlyContinue) {
  & python (Join-Path $PSScriptRoot "local_server.py") --port $port
  exit $LASTEXITCODE
}
if (Get-Command node -ErrorAction SilentlyContinue) {
  & node (Join-Path $PSScriptRoot "local_server.js") $port
  exit $LASTEXITCODE
}
Write-Error "Python yoki Node topilmadi. Frontend serverini ishga tushirib bo'lmadi."
exit 1
