[CmdletBinding()]
param(
    [ValidateRange(1, 90)][int]$Days = 30,
    [string]$TimeZone = 'UTC',
    [ValidateSet('files', 'requests')][string]$Table = 'files',
    [ValidateRange(1, 200)][int]$Limit = 200,
    [switch]$SummaryOnly
)
$ErrorActionPreference = 'Stop'
$projectDirectory = Split-Path -Parent $PSScriptRoot
$tokenPath = Join-Path $projectDirectory '.secrets/admin-token'
if (-not (Test-Path -LiteralPath $tokenPath)) { throw 'Missing local administrator token in .secrets/admin-token.' }
$headers = @{ Authorization = 'Bearer ' + (Get-Content -LiteralPath $tokenPath -Raw).Trim() }
$query = '?days=' + $Days + '&tz=' + [uri]::EscapeDataString($TimeZone) + '&table=' + $Table + '&limit=' + $Limit
try {
    $result = Invoke-RestMethod -Uri ('https://download.cafe-launcher.saibamidori.com/v1/admin/stats' + $query) -Headers $headers -TimeoutSec 30
} catch { throw 'Could not read mirror statistics. Check the deployed Worker and administrator token.' }
if ($SummaryOnly) { $result.summary | ConvertTo-Json } else { $result | ConvertTo-Json -Depth 8 }
