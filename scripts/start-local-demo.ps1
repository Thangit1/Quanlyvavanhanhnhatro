<#
.SYNOPSIS
Start the localhost demo using .env and frontend/.env.local.
.EXAMPLE
powershell -ExecutionPolicy Bypass -File .\scripts\start-local-demo.ps1
.EXAMPLE
powershell -ExecutionPolicy Bypass -File .\scripts\start-local-demo.ps1 -Build
#>
param([switch]$Build)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root 'boarding-house-backend'
$frontend = Join-Path $root 'boarding-house-frontend'
$logs = Join-Path $PSScriptRoot '.demo-local'
$jar = Join-Path $backend 'target\boarding-house-backend-0.0.1-SNAPSHOT-exec.jar'
$java = (Get-Command java -ErrorAction Stop).Source
$node = (Get-Command node -ErrorAction Stop).Source

function Test-Port([int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $task = $client.ConnectAsync('127.0.0.1', $Port)
        return ($task.Wait(500) -and $client.Connected)
    } catch { return $false } finally { $client.Dispose() }
}
function Wait-Http([string]$Url, [int]$Seconds = 45) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    do {
        try {
            if ((Invoke-WebRequest $Url -UseBasicParsing -TimeoutSec 3).StatusCode -eq 200) { return }
        } catch { }
        Start-Sleep -Seconds 1
    } while ((Get-Date) -lt $deadline)
    throw "Not ready: $Url. Check logs in $logs."
}

foreach ($file in @((Join-Path $root '.env'), (Join-Path $frontend '.env.local'))) {
    if (-not (Test-Path -LiteralPath $file)) { throw "Missing configuration: $file" }
}
if (-not (Test-Port 3306)) { throw 'MySQL must be running on localhost:3306 first.' }
if ($Build) {
    if ((Test-Port 3000) -or (Test-Port 8080)) { throw 'Stop the running demo before rebuilding.' }
    Push-Location $backend
    try {
        & .\mvnw.cmd package -DskipTests
        if ($LASTEXITCODE -ne 0) { throw 'Backend build failed.' }
    } finally { Pop-Location }
    Push-Location $frontend
    try {
        & npm.cmd run build -- --webpack
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
    } finally { Pop-Location }
}
if (-not (Test-Path -LiteralPath $jar)) { throw 'Backend JAR missing. Run this script with -Build.' }
if (-not (Test-Path -LiteralPath (Join-Path $frontend '.next\BUILD_ID'))) {
    throw 'Frontend build missing. Run this script with -Build.'
}
New-Item -ItemType Directory -Path $logs -Force | Out-Null
if (-not (Test-Port 8080)) {
    $process = Start-Process -FilePath $java -WorkingDirectory $backend -WindowStyle Hidden -PassThru `
        -ArgumentList @('-Dfile.encoding=UTF-8', '-Xmx512m', '-XX:+UseSerialGC', '-jar', 'target/boarding-house-backend-0.0.1-SNAPSHOT-exec.jar',
            '--spring.profiles.active=local', '--logging.level.com.thangit.boardinghouse=INFO', '--debug=false') `
        -RedirectStandardOutput (Join-Path $logs 'backend.log') -RedirectStandardError (Join-Path $logs 'backend-error.log')
    Set-Content -LiteralPath (Join-Path $logs 'backend.pid') -Value $process.Id
}
Wait-Http 'http://localhost:8080/api/v1/health'
if (-not (Test-Port 3000)) {
    $process = Start-Process -FilePath $node -WorkingDirectory $frontend -WindowStyle Hidden -PassThru `
        -ArgumentList @('--max-old-space-size=512', 'node_modules/next/dist/bin/next', 'start', '-p', '3000') `
        -RedirectStandardOutput (Join-Path $logs 'frontend.log') -RedirectStandardError (Join-Path $logs 'frontend-error.log')
    Set-Content -LiteralPath (Join-Path $logs 'frontend.pid') -Value $process.Id
}
Wait-Http 'http://localhost:3000/login'
Wait-Http 'http://localhost:3000/api/backend/v1/health'
Write-Host 'Demo ready: http://localhost:3000/login'
Write-Host "Logs: $logs"
