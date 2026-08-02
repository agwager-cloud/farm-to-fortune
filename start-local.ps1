$root = $PSScriptRoot

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\server'; npm run dev"
Start-Sleep -Seconds 1
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\client'; npm run dev"

$localIp = Get-NetIPConfiguration -ErrorAction SilentlyContinue |
    Where-Object {
        $_.NetAdapter.Status -eq "Up" -and
        $_.IPv4DefaultGateway -ne $null -and
        $_.IPv4Address.IPAddress
    } |
    Select-Object -First 1 |
    ForEach-Object { $_.IPv4Address.IPAddress }

Write-Host ""
Write-Host "Server and client terminals opened."
Write-Host "On this PC: http://localhost:5173"

if ($localIp) {
    Write-Host "On an iPad connected to the same Wi-Fi: http://$($localIp):5173"
    Write-Host "The iPad will automatically connect to ws://$($localIp):10000"
} else {
    Write-Host "Run ipconfig and open http://YOUR-PC-IP:5173 on the iPad."
}

Write-Host ""
Write-Host "Keep both terminal windows open while testing."
