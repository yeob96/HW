# 개발 서버 세 개를 각각 새 창으로 띄운다: Spring(8080) · JEV 에이전트(8001) · Vite(5173)
#   ./dev.ps1            H2 로컬 DB
#   ./dev.ps1 -Oracle    Oracle Autonomous DB (docs/oracle-cloud-setup.md)
param([switch]$Oracle)

$root = $PSScriptRoot
$springProfile = if ($Oracle) { 'oracle' } else { 'local' }

if (-not (Test-Path "$root/agent/.venv")) {
    Write-Host '에이전트 가상환경을 만듭니다…'
    python -m venv "$root/agent/.venv"
    & "$root/agent/.venv/Scripts/python" -m pip install -q -r "$root/agent/requirements.txt"
}

Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root/backend'; `$env:SPRING_PROFILES_ACTIVE='$springProfile'; ./gradlew bootRun"
Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root/agent'; .venv/Scripts/python -m uvicorn jev.server:app --port 8001"
Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root'; npm run dev"

Write-Host "백엔드($springProfile) · 에이전트 · 프론트를 띄웠습니다. http://localhost:5173"
