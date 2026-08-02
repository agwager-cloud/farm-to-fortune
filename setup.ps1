$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "Installing client dependencies..."
npm --prefix client install

Write-Host "Installing server dependencies..."
npm --prefix server install

if (-not (Test-Path "client\.env")) {
    Copy-Item "client\.env.example" "client\.env"
}

Write-Host ""
Write-Host "Setup complete."
Write-Host "Run .\start-local.ps1 to open the server and client terminals."
