param(
    [Parameter(Mandatory = $false)]
    [string]$ServerUrl = ""
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Normalize-RenderWebSocketUrl {
    param([string]$Value)

    $url = $Value.Trim().TrimEnd("/")
    if ($url -match '^https://') {
        $url = 'wss://' + $url.Substring(8)
    } elseif ($url -match '^http://') {
        $url = 'ws://' + $url.Substring(7)
    }
    return $url
}

$productionEnvPath = Join-Path $PSScriptRoot "client\.env.production"

if ([string]::IsNullOrWhiteSpace($ServerUrl) -and (Test-Path $productionEnvPath)) {
    $savedLine = Get-Content $productionEnvPath |
        Where-Object { $_ -match '^VITE_SERVER_URL=' } |
        Select-Object -First 1
    if ($savedLine) {
        $ServerUrl = $savedLine.Substring('VITE_SERVER_URL='.Length)
    }
}

if ([string]::IsNullOrWhiteSpace($ServerUrl)) {
    $ServerUrl = Read-Host "Paste the Render server URL (https://YOUR-SERVICE.onrender.com)"
}

$ServerUrl = Normalize-RenderWebSocketUrl $ServerUrl

if ($ServerUrl -notmatch '^wss://[A-Za-z0-9.-]+(?::[0-9]+)?(?:/.*)?$') {
    throw "The production server must be a secure WebSocket URL such as wss://farm-to-fortune-server.onrender.com"
}

Set-Content -Path $productionEnvPath -Value "VITE_SERVER_URL=$ServerUrl" -Encoding ASCII
Write-Host "Production WebSocket URL: $ServerUrl" -ForegroundColor Cyan

Write-Host "Running the asset audit..." -ForegroundColor Cyan
npm --prefix client run audit:assets
if ($LASTEXITCODE -ne 0) { throw "Asset audit failed." }

Write-Host "Building the production client..." -ForegroundColor Cyan
npm --prefix client run build
if ($LASTEXITCODE -ne 0) { throw "Client build failed." }

$distIndex = Join-Path $PSScriptRoot "client\dist\index.html"
if (-not (Test-Path $distIndex)) {
    throw "Build completed without client\dist\index.html."
}

$releaseDir = Join-Path $PSScriptRoot "release"
New-Item -ItemType Directory -Path $releaseDir -Force | Out-Null

$zipPath = Join-Path $releaseDir "Farm-to-Fortune-v0.1.35-itch.zip"
$checksumPath = "$zipPath.sha256.txt"

if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
if (Test-Path $checksumPath) { Remove-Item $checksumPath -Force }

Compress-Archive -Path "client\dist\*" -DestinationPath $zipPath -CompressionLevel Optimal

Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    $hasRootIndex = $archive.Entries | Where-Object { $_.FullName -eq "index.html" }
    if (-not $hasRootIndex) {
        throw "The itch.io ZIP does not contain index.html at the ZIP root."
    }
} finally {
    $archive.Dispose()
}

$hash = (Get-FileHash -Path $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  $(Split-Path $zipPath -Leaf)" | Set-Content -Path $checksumPath -Encoding ASCII

Write-Host "" 
Write-Host "Itch.io build created successfully:" -ForegroundColor Green
Write-Host $zipPath
Write-Host "SHA-256:" $hash
Write-Host "Upload this ZIP as an HTML5 browser build on itch.io."
