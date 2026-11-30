<#
.SYNOPSIS
  Chạy SmartHome AI trên máy này cho người khác test qua Cloudflare Tunnel.

.DESCRIPTION
  Mở các cửa sổ PowerShell riêng cho MySQL, backend, frontend (và cloudflared nếu chưa có link).
  App chạy trong cửa sổ của bạn nên không bị Claude Code tự tắt khi thiếu RAM. Đóng cửa sổ = dừng phần đó.
  Frontend gọi API qua proxy cùng địa chỉ /api/backend nên chỉ cần MỘT tunnel vào cổng 3000.

.EXAMPLE
  .\scripts\demo-tunnel.ps1                       # tự mở cloudflared và lấy link mới
  .\scripts\demo-tunnel.ps1 -Url https://abc.trycloudflare.com   # đã có cửa sổ cloudflared đang chạy
  .\scripts\demo-tunnel.ps1 -NoTunnel             # chỉ chạy trên máy (http://localhost:3000)
  .\scripts\demo-tunnel.ps1 -Build                # build lại backend + frontend trước khi chạy
#>
param(
    [string]$Url,
    [switch]$NoTunnel,
    [switch]$Build,
    [string]$JavaHome = 'C:\Program Files\Android\Android Studio\jbr',
    [string]$MysqlExe = 'D:\mysql8\PFiles64\MySQL\MySQL Server 8.4\bin\mysqld.exe',
    [string]$MysqlIni = 'D:\mysql8\my.ini',
    [string]$Cloudflared = 'C:\Program Files (x86)\cloudflared\cloudflared.exe',
    [int]$BackendHeapMb = 512
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$backendDir = Join-Path $root 'boarding-house-backend'
$frontendDir = Join-Path $root 'boarding-house-frontend'
$jar = Join-Path $backendDir 'target\boarding-house-backend-0.0.1-SNAPSHOT-exec.jar'
$logDir = Join-Path $env:TEMP 'smarthome-demo'
New-Item -ItemType Directory -Force $logDir | Out-Null

function Test-Port([int]$port) {
    return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}
function Stop-Port([int]$port) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}
function Wait-Http([string]$address, [int]$seconds) {
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) {
        try { if ((Invoke-WebRequest $address -UseBasicParsing -TimeoutSec 5).StatusCode -eq 200) { return $true } } catch { }
        Start-Sleep -Seconds 2
    }
    return $false
}
function Start-Window([string]$title, [string]$command) {
    $full = "`$Host.UI.RawUI.WindowTitle = '$title'; $command"
    Start-Process powershell -ArgumentList @('-NoExit', '-ExecutionPolicy', 'Bypass', '-Command', $full) | Out-Null
}

$free = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB
Write-Host ("RAM trống: {0:N1} GB" -f $free)
if ($free -lt 1.5) { Write-Warning 'RAM thấp (< 1.5 GB). Nên đóng Edge/ứng dụng nặng để app không bị chậm.' }

# 1. Build (tùy chọn). Frontend phải build với API cùng địa chỉ /api/backend để chạy được qua tunnel.
if ($Build) {
    Write-Host '== Build backend (bỏ qua test)…'
    $env:JAVA_HOME = $JavaHome
    Push-Location $backendDir; & .\mvnw.cmd -q clean package -DskipTests; $code = $LASTEXITCODE; Pop-Location
    if ($code -ne 0) { throw 'Build backend thất bại.' }
    Write-Host '== Build frontend…'
    Push-Location $frontendDir
    $env:NEXT_PUBLIC_API_BASE_URL = '/api/backend'; $env:NEXT_PUBLIC_API_URL = '/api/backend'
    $env:NODE_OPTIONS = '--max-old-space-size=1536'
    & npm.cmd run build -- --webpack; $code = $LASTEXITCODE; Pop-Location
    if ($code -ne 0) { throw 'Build frontend thất bại.' }
}
if (-not (Test-Path $jar)) { throw "Chưa có $jar. Chạy lại với -Build." }
if (-not (Test-Path (Join-Path $frontendDir '.next\BUILD_ID'))) { throw 'Frontend chưa build. Chạy lại với -Build.' }

# 2. Link tunnel: dùng -Url có sẵn, hoặc tự mở cloudflared và đọc link từ log.
if (-not $NoTunnel -and -not $Url) {
    if (-not (Test-Path $Cloudflared)) { throw "Không thấy cloudflared tại $Cloudflared" }
    $tunnelLog = Join-Path $logDir 'cloudflared.log'
    Remove-Item $tunnelLog -ErrorAction SilentlyContinue
    # Ghi lại đúng những gì cửa sổ in ra (kể cả lỗi): --logfile không ghi các lỗi khi xin link.
    Start-Window 'SmartHome - Tunnel (đóng = link chết)' "& '$Cloudflared' tunnel --url http://localhost:3000 2>&1 | ForEach-Object { `$_.ToString() } | Tee-Object -FilePath '$tunnelLog'"
    Write-Host '== Đang tạo link Cloudflare Tunnel…'
    # Máy ít RAM/mạng chậm: Cloudflare có thể mất hơn 1 phút mới cấp link.
    $deadline = (Get-Date).AddSeconds(120)
    while (-not $Url -and (Get-Date) -lt $deadline) {
        Start-Sleep -Seconds 3
        if (Test-Path $tunnelLog) {
            $m = Select-String -Path $tunnelLog -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -AllMatches |
                ForEach-Object { $_.Matches.Value } | Where-Object { $_ -ne 'https://api.trycloudflare.com' } | Select-Object -First 1
            if ($m) { $Url = $m }
        }
    }
    if (-not $Url) {
        Write-Warning 'Cloudflare chưa cấp link sau 120 giây. Vài dòng log cuối của cloudflared:'
        if (Test-Path $tunnelLog) { Get-Content $tunnelLog -Tail 8 | ForEach-Object { Write-Host "  $_" } }
        if (-not (Get-Process cloudflared -ErrorAction SilentlyContinue)) { Write-Warning 'cloudflared đã thoát — xem lỗi ở cửa sổ SmartHome - Tunnel.' }
        throw 'Không lấy được link tunnel. Đóng cửa sổ Tunnel, kiểm tra mạng rồi chạy lại script (hoặc tự chạy cloudflared rồi dùng -Url).'
    }
}
if ($Url) { $Url = $Url.TrimEnd('/') }

# 3. MySQL (bỏ qua nếu đã chạy).
if (Test-Port 3306) { Write-Host '== MySQL đã chạy (3306).' }
else {
    Start-Window 'SmartHome - MySQL' "& '$MysqlExe' --defaults-file='$MysqlIni' --console"
    Write-Host '== Đang mở MySQL…'
    $deadline = (Get-Date).AddSeconds(60)
    while (-not (Test-Port 3306) -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 2 }
    if (-not (Test-Port 3306)) { throw 'MySQL không mở được cổng 3306.' }
}

# 4. Backend: tin cậy Origin của link tunnel (đăng nhập dùng cookie + kiểm tra Origin).
Stop-Port 8080
$origins = if ($Url) { "http://localhost:3000,$Url" } else { 'http://localhost:3000' }
$public = if ($Url) { $Url } else { 'http://localhost:3000' }
Start-Window 'SmartHome - Backend 8080' ("`$env:FRONTEND_URL='$origins'; `$env:FRONTEND_PUBLIC_URL='$public'; Set-Location '$backendDir'; " +
    "& '$JavaHome\bin\java.exe' -Xmx${BackendHeapMb}m -XX:+UseSerialGC -jar '$jar' --spring.profiles.active=local")
Write-Host '== Đang mở backend (khoảng 30–60 giây)…'
if (-not (Wait-Http 'http://localhost:8080/api/v1/health' 150)) { throw 'Backend chưa lên sau 150 giây. Xem cửa sổ Backend.' }

# 5. Frontend: proxy /api/backend → backend; cho phép Origin công khai của tunnel.
Stop-Port 3000
$allowed = if ($Url) { "`$env:AUTH_PROXY_ALLOWED_ORIGINS='$Url'; " } else { '' }
Start-Window 'SmartHome - Frontend 3000' ("`$env:AUTH_PROXY_BACKEND_URL='http://localhost:8080/api'; $allowed" +
    "`$env:PORT='3000'; `$env:NODE_OPTIONS='--max-old-space-size=384'; Set-Location '$frontendDir'; npm.cmd run start")
Write-Host '== Đang mở frontend…'
if (-not (Wait-Http 'http://localhost:3000/login' 90)) { throw 'Frontend chưa lên sau 90 giây. Xem cửa sổ Frontend.' }
if ($Url -and -not (Wait-Http "$Url/login" 60)) { Write-Warning 'Link tunnel chưa phản hồi; thử lại sau 1 phút.' }

Write-Host ''
Write-Host '================ SmartHome AI đã chạy ================' -ForegroundColor Green
Write-Host "Trên máy này : http://localhost:3000"
if ($Url) { Write-Host "Gửi bạn test: $Url" -ForegroundColor Cyan }
Write-Host 'Tài khoản demo (mật khẩu theo seed): tenant@, owner@, manager@, accountant@, technician@smarthome.vn'
Write-Host 'Giữ các cửa sổ SmartHome mở và không để máy ngủ. Đóng cửa sổ = dừng phần đó.'
