# 개발 서버 세 개를 각각 새 창으로 띄운다: hw_bnd Spring(8080) · hw_ai JEV 에이전트(8001) · hw_fnd Vite(5173)
#   ./dev.ps1            DB 는 Oracle Autonomous DB (기본 프로파일, docs/oracle-cloud-setup.md)

$root = $PSScriptRoot

if (-not (Test-Path "$root/hw_ai/.venv")) {
    Write-Host '에이전트 가상환경을 만듭니다…'
    python -m venv "$root/hw_ai/.venv"
    & "$root/hw_ai/.venv/Scripts/python" -m pip install -q -r "$root/hw_ai/requirements.txt"
}

Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root/hw_bnd'; ./gradlew bootRun"
Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root/hw_ai'; .venv/Scripts/python -m uvicorn jev.server:app --port 8001"
Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root/hw_fnd'; if (-not (Test-Path node_modules)) { npm install }; npm run dev"

Write-Host "백엔드(Oracle) · 에이전트 · 프론트를 띄웠습니다. http://localhost:5173"
