param(
    [Parameter(Mandatory = $false)]
    [string]$ServerUrl = ""
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$ReleaseVersion = "v0.1.38"
$DefaultRenderUrl = "https://farm-to-fortune-server.onrender.com"
$ExpectedWebSocketUrl = "wss://farm-to-fortune-server.onrender.com"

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
    $ServerUrl = $DefaultRenderUrl
}

$ServerUrl = Normalize-RenderWebSocketUrl $ServerUrl

if ($ServerUrl -notmatch '^wss://[A-Za-z0-9.-]+(?::[0-9]+)?(?:/.*)?$') {
    throw "The production server must be a secure WebSocket URL such as $ExpectedWebSocketUrl"
}

if ($ServerUrl -ne $ExpectedWebSocketUrl) {
    Write-Warning "Building with $ServerUrl instead of the verified Farm to Fortune server $ExpectedWebSocketUrl"
}

Set-Content -Path $productionEnvPath -Value "VITE_SERVER_URL=$ServerUrl" -Encoding ASCII
Write-Host "Production WebSocket URL: $ServerUrl" -ForegroundColor Cyan

Write-Host "Running the case-sensitive asset audit..." -ForegroundColor Cyan
npm --prefix client run audit:assets
if ($LASTEXITCODE -ne 0) { throw "Asset audit failed." }

Write-Host "Building the production client..." -ForegroundColor Cyan
npm --prefix client run build
if ($LASTEXITCODE -ne 0) { throw "Client build failed." }

Write-Host "Validating itch.io paths, assets and server URL..." -ForegroundColor Cyan
npm --prefix client run validate:itch
if ($LASTEXITCODE -ne 0) { throw "itch.io build validation failed." }

$distIndex = Join-Path $PSScriptRoot "client\dist\index.html"
if (-not (Test-Path $distIndex)) {
    throw "Build completed without client\dist\index.html."
}

$releaseDir = Join-Path $PSScriptRoot "release"
New-Item -ItemType Directory -Path $releaseDir -Force | Out-Null

$zipPath = Join-Path $releaseDir "Farm-to-Fortune-$ReleaseVersion-itch.zip"
$checksumPath = "$zipPath.sha256.txt"

if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
if (Test-Path $checksumPath) { Remove-Item $checksumPath -Force }

Compress-Archive -Path "client\dist\*" -DestinationPath $zipPath -CompressionLevel Optimal

Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    $entries = @($archive.Entries)
    $hasRootIndex = $entries | Where-Object { $_.FullName -eq "index.html" }
    if (-not $hasRootIndex) {
        throw "The itch.io ZIP does not contain index.html at the ZIP root."
    }

    $unexpectedRootFolder = $entries |
        Where-Object { $_.FullName -match '^(?:dist|client)/' } |
        Select-Object -First 1
    if ($unexpectedRootFolder) {
        throw "The itch.io ZIP contains an unwanted outer folder: $($unexpectedRootFolder.FullName)"
    }

    $absolutePathEntry = $entries |
        Where-Object { $_.FullName.StartsWith("/") -or $_.FullName.Contains("\\") } |
        Select-Object -First 1
    if ($absolutePathEntry) {
        throw "The itch.io ZIP contains an unsafe path: $($absolutePathEntry.FullName)"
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
Write-Host "Recommended itch.io viewport: 1280 x 720; enable Fullscreen and Mobile Friendly."
