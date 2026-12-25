param([switch]$SkipFrontendBuild)
$ErrorActionPreference = "Stop"
$localDb = Get-Command sqllocaldb -ErrorAction SilentlyContinue
if ($localDb) { & sqllocaldb start MSSQLLocalDB | Out-Null }
if (-not $SkipFrontendBuild) {
    Write-Host "Building React frontend (web -> api/wwwroot)..." -ForegroundColor Cyan
    Push-Location (Join-Path $PSScriptRoot "web")
    try { npm run build } finally { Pop-Location }
}
Write-Host "Starting Nihongo Web at http://localhost:5178 ..." -ForegroundColor Green
Start-Process "http://localhost:5178"
dotnet run --project (Join-Path $PSScriptRoot "api\Nihongo.Api.csproj")
