<#
.SYNOPSIS
Configure the local owner's integrations from .env and run connection checks.
.DESCRIPTION
Run from PowerShell with -ExecutionPolicy Bypass. Requires Java 21 and a built
backend executable JAR. Secrets stay in .env/encrypted DB and are never printed.
Default mode does not send email, push notifications, AI generations or payment requests.
Use -CheckAi to verify the existing AI configuration without changing any settings.
Add -TestAiGeneration to send one short AI request (uses provider credits).
Add -FreeGoogle to configure Google Gemma :free models, verifying zero token
prices before saving. Add -RepairOpenRouterKey to verify and copy a stored
OpenRouter fallback key into the primary credential field.
Add -OtherFreeFallbacks with -FreeGoogle only when non-Google free fallback
models have been authorized. -TestAssistant uses synthetic room counts by default.
Only add -ActualRoomCounts with explicit permission to send the owner's aggregate
room/vacancy counts to the configured AI providers; no names/contact data are sent.
#>
param([switch]$CheckAi, [switch]$TestAiGeneration, [switch]$RepairOpenRouterKey, [switch]$FreeGoogle,
    [switch]$OtherFreeFallbacks, [switch]$TestAssistant, [switch]$ActualRoomCounts, [switch]$ConfigureBank,
    [switch]$ConfigureVnpay)
$ErrorActionPreference = 'Stop'
if ($TestAiGeneration -and -not $CheckAi) { throw '-TestAiGeneration requires -CheckAi.' }
if ($RepairOpenRouterKey -and -not $CheckAi) { throw '-RepairOpenRouterKey requires -CheckAi.' }
if ($FreeGoogle -and -not $CheckAi) { throw '-FreeGoogle requires -CheckAi.' }
if ($OtherFreeFallbacks -and -not $FreeGoogle) { throw '-OtherFreeFallbacks requires -FreeGoogle.' }
if ($TestAssistant -and -not $CheckAi) { throw '-TestAssistant requires -CheckAi.' }
if ($ActualRoomCounts -and -not $TestAssistant) { throw '-ActualRoomCounts requires -TestAssistant and explicit data-sharing permission.' }
$root = Split-Path -Parent $PSScriptRoot
$jar = Join-Path $root 'boarding-house-backend\target\boarding-house-backend-0.0.1-SNAPSHOT-exec.jar'
$classes = Join-Path $root 'boarding-house-backend\target\classes'
if (-not (Test-Path -LiteralPath $jar) -or -not (Test-Path -LiteralPath $classes)) {
    throw 'Build the backend first: cd boarding-house-backend; .\mvnw.cmd package -DskipTests'
}
$lib = Join-Path $PSScriptRoot '.demo-local\lib'
New-Item -ItemType Directory -Force -Path $lib | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($jar)
try {
    foreach ($entry in $archive.Entries) {
        if ($entry.FullName -like 'BOOT-INF/lib/*.jar') {
            $target = Join-Path $lib $entry.Name
            if (-not (Test-Path -LiteralPath $target)) {
                [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $false)
            }
        }
    }
} finally { $archive.Dispose() }
Push-Location $root
try {
    $setupArguments = @()
    if ($CheckAi) { $setupArguments += '--check-ai' }
    if ($TestAiGeneration) { $setupArguments += '--generate' }
    if ($RepairOpenRouterKey) { $setupArguments += '--repair-openrouter-key' }
    if ($FreeGoogle) { $setupArguments += '--free-google' }
    if ($OtherFreeFallbacks) { $setupArguments += '--other-free-fallbacks' }
    if ($TestAssistant) { $setupArguments += '--assistant' }
    if ($ActualRoomCounts) { $setupArguments += '--actual-counts' }
    if ($ConfigureBank) { $setupArguments += '--configure-bank' }
    if ($ConfigureVnpay) { $setupArguments += '--configure-vnpay' }
    & java '-Dfile.encoding=UTF-8' --class-path 'boarding-house-backend/target/classes;scripts/.demo-local/lib/*' scripts/LocalIntegrationSetup.java @setupArguments
    if ($LASTEXITCODE -ne 0) { throw 'Integration setup failed. Configuration may be partially applied; review the result before retrying.' }
} finally { Pop-Location }
