param(
  [Parameter(Mandatory = $true)]
  [string]$InstallerPath
)

$ErrorActionPreference = "Stop"
$installDir = Join-Path $env:ProgramFiles "NEXORA"
$profileId = $null
$dashboardPort = $null
$browserPort = $null
$app = $null
$sidecar = $null

if (Test-Path -LiteralPath $installDir) {
  throw "Smoke-test target already exists; refusing to remove it: $installDir"
}

if (-not ("NexoraWindowProbe" -as [type])) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class NexoraWindowProbe {
  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hWnd);
}
"@
}

function Write-NexoraDiagnostics {
  param([string]$Reason)

  Write-Host "NEXORA acceptance diagnostic: $Reason"
  if ($app) {
    try {
      $app.Refresh()
      if ($app.HasExited) {
        $app.WaitForExit(0)
        Write-Host "nexora.exe exited with code $($app.ExitCode)"
      } else {
        Write-Host "nexora.exe is still running (PID $($app.Id))"
      }
    } catch {
      Write-Host "Could not inspect nexora.exe process: $($_.Exception.Message)"
    }
  }
  if ($sidecar) {
    try {
      $sidecar.Refresh()
      if ($sidecar.HasExited) {
        $sidecar.WaitForExit(0)
        Write-Host "nexora-sidecar exited with code $($sidecar.ExitCode)"
      } else {
        Write-Host "nexora-sidecar is still running (PID $($sidecar.Id))"
      }
    } catch {
      Write-Host "Could not inspect nexora-sidecar process: $($_.Exception.Message)"
    }
  }

  try {
    $events = @(Get-WinEvent -FilterHashtable @{
      LogName = "Application"
      StartTime = (Get-Date).AddMinutes(-10)
    } -ErrorAction SilentlyContinue |
      Where-Object {
        $_.ProviderName -match "Application Error|Windows Error Reporting|\.NET Runtime" -or
        $_.Message -match "nexora|chromium|chrome\.exe|bun"
      } |
      Select-Object -First 12)
    foreach ($event in $events) {
      Write-Host "----- Windows Application event $($event.Id) from $($event.ProviderName) at $($event.TimeCreated) -----"
      Write-Host $event.Message
    }
  } catch {
    Write-Host "Could not read Windows Application events: $($_.Exception.Message)"
  }

  $roots = @()
  if ($env:APPDATA) { $roots += (Join-Path $env:APPDATA "com.aliasmode.desktop") }
  if ($env:LOCALAPPDATA) { $roots += (Join-Path $env:LOCALAPPDATA "com.aliasmode.desktop") }
  if ($env:APPDATA) { $roots += (Join-Path $env:APPDATA "NEXORA") }
  if ($env:LOCALAPPDATA) { $roots += (Join-Path $env:LOCALAPPDATA "NEXORA") }

  foreach ($root in $roots) {
    $logsDir = Join-Path $root "logs"
    if (-not (Test-Path -LiteralPath $logsDir -PathType Container)) { continue }
    $files = @(Get-ChildItem -LiteralPath $logsDir -Filter "*.log" -File -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending | Select-Object -First 3)
    foreach ($file in $files) {
      Write-Host "----- NEXORA sidecar log: $($file.FullName) -----"
      Get-Content -LiteralPath $file.FullName -Tail 200 -ErrorAction Continue
    }
  }
}

function Invoke-NexoraApi {
  param(
    [string]$BaseUrl,
    [string]$Path,
    [string]$Method = "GET",
    [object]$Body = $null,
    [int]$TimeoutSec = 20
  )
  $requestParams = @{
    Uri = "$BaseUrl$Path"
    Method = $Method
    TimeoutSec = $TimeoutSec
    ErrorAction = "Stop"
  }
  if ($null -ne $Body) {
    $requestParams.ContentType = "application/json"
    $requestParams.Body = $Body | ConvertTo-Json -Depth 20 -Compress
  }
  return Invoke-RestMethod @requestParams
}

$installer = (Resolve-Path -LiteralPath $InstallerPath).Path
$install = Start-Process -FilePath $installer -ArgumentList @("/S") -Wait -PassThru
if ($install.ExitCode -ne 0) {
  throw "NEXORA installer exited with code $($install.ExitCode)"
}

if (-not (Test-Path -LiteralPath $installDir -PathType Container)) {
  throw "NEXORA was not installed into Program Files: $installDir"
}

$required = @("nexora.exe", "nexora-sidecar.exe", "nexora-mcp.exe")
foreach ($file in $required) {
  $path = Join-Path $installDir $file
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw "Installed NEXORA file is missing: $file"
  }
}

$appPath = Join-Path $installDir "nexora.exe"
$app = Start-Process -FilePath $appPath -WorkingDirectory $installDir -PassThru
try {
  $deadline = (Get-Date).AddSeconds(90)
  $windowReady = $false
  while ((Get-Date) -lt $deadline) {
    $app.Refresh()
    if ($app.HasExited) {
      throw "NEXORA exited during startup with code $($app.ExitCode)"
    }
    if (-not $windowReady -and $app.MainWindowHandle -ne 0) {
      $windowReady = [NexoraWindowProbe]::IsWindowVisible($app.MainWindowHandle)
    }
    if ($windowReady) { break }
    Start-Sleep -Seconds 1
  }
  $app.Refresh()
  if ($app.HasExited) {
    throw "NEXORA exited after startup with code $($app.ExitCode)"
  }
  if (-not $windowReady) {
    throw "NEXORA did not create a visible main window"
  }

  $sidecarDeadline = (Get-Date).AddSeconds(45)
  while ((Get-Date) -lt $sidecarDeadline) {
    $sidecar = Get-Process -Name "nexora-sidecar" -ErrorAction SilentlyContinue |
      Where-Object { $_.StartTime -ge $app.StartTime.AddSeconds(-2) } |
      Select-Object -First 1
    if ($sidecar) { break }
    Start-Sleep -Seconds 1
  }
  if (-not $sidecar) {
    throw "NEXORA main window appeared, but its local browser service did not start"
  }

  # The sidecar can own more than one loopback listener. Identify the dashboard
  # by its actual profiles API instead of assuming a port or listener ordering.
  $dashboardDeadline = (Get-Date).AddSeconds(90)
  while ((Get-Date) -lt $dashboardDeadline -and -not $dashboardPort) {
    # The sidecar writes its bound dashboard port to its persistent log after Bun.serve is ready.
    $logRoots = @()
    if ($env:APPDATA) { $logRoots += (Join-Path $env:APPDATA "com.aliasmode.desktop\logs") }
    if ($env:LOCALAPPDATA) { $logRoots += (Join-Path $env:LOCALAPPDATA "com.aliasmode.desktop\logs") }
    foreach ($logsDir in $logRoots) {
      if (-not (Test-Path -LiteralPath $logsDir -PathType Container)) { continue }
      $files = @(Get-ChildItem -LiteralPath $logsDir -Filter "*.log" -File -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 2)
      foreach ($file in $files) {
        $logText = Get-Content -LiteralPath $file.FullName -Raw -ErrorAction SilentlyContinue
        if ($logText -match "dashboard \+ API on http://127\.0\.0\.1:(\d+)") {
          $candidatePort = [int]$Matches[1]
          try {
            $roster = Invoke-NexoraApi -BaseUrl "http://127.0.0.1:$candidatePort" -Path "/ui/api/profiles"
            if ($null -ne $roster.profiles) {
              $dashboardPort = $candidatePort
              break
            }
          } catch {}
        }
      }
      if ($dashboardPort) { break }
    }

    if (-not $dashboardPort) {
      $listeners = @(Get-NetTCPConnection -State Listen -OwningProcess $sidecar.Id -ErrorAction SilentlyContinue)
      foreach ($listener in $listeners) {
        $baseUrl = "http://127.0.0.1:$($listener.LocalPort)"
        try {
          $roster = Invoke-NexoraApi -BaseUrl $baseUrl -Path "/ui/api/profiles"
          if ($null -ne $roster.profiles) {
            $dashboardPort = [int]$listener.LocalPort
            break
          }
        } catch {
          # Try the sidecar's next loopback listener.
        }
      }
    }
    if (-not $dashboardPort) { Start-Sleep -Seconds 1 }
  }
  if (-not $dashboardPort) {
    Write-NexoraDiagnostics -Reason "dashboard profiles API was not found within 90 seconds"
    $listeners = @(Get-NetTCPConnection -State Listen -OwningProcess $sidecar.Id -ErrorAction SilentlyContinue)
    Write-Host "Sidecar listener ports: $($listeners.LocalPort -join ', ')"
    throw "NEXORA window and sidecar started, but the local profiles API did not become ready"
  }

  $baseUrl = "http://127.0.0.1:$dashboardPort"
  $page = Invoke-WebRequest -Uri "$baseUrl/" -TimeoutSec 20 -ErrorAction Stop
  if ($page.StatusCode -ne 200 -or $page.Content -notmatch "<title>NEXORA</title>") {
    throw "NEXORA dashboard did not return its expected HTML page"
  }

  $roster = Invoke-NexoraApi -BaseUrl $baseUrl -Path "/ui/api/profiles"
  if ($null -eq $roster.profiles) {
    throw "NEXORA profiles API returned an unexpected response"
  }

  $created = Invoke-NexoraApi -BaseUrl $baseUrl -Path "/ui/api/profiles" -Method "POST" -Body @{
    name = "NEXORA Windows acceptance smoke"
    chromiumRuntime = "aliasmode"
  }
  if (-not $created.ok -or -not $created.id) {
    throw "NEXORA could not create a local Chromium profile: $($created | ConvertTo-Json -Compress)"
  }
  $profileId = [string]$created.id
  Write-Host "Created temporary local Chromium profile: $profileId"

  # This is the first real browser test: it downloads/verifies the pinned runtime
  # if needed, launches Chromium, and exposes its DevTools endpoint.
  try {
    $open = Invoke-NexoraApi -BaseUrl $baseUrl -Path "/ui/api/profiles/$profileId/open" -Method "POST" -TimeoutSec 600
  } catch {
    Write-NexoraDiagnostics -Reason $_.Exception.Message
    throw
  }
  if (-not $open.ok -or -not $open.port) {
    throw "NEXORA could not launch the Chromium profile: $($open | ConvertTo-Json -Compress)"
  }
  $browserPort = [int]$open.port

  $browserDeadline = (Get-Date).AddMinutes(8)
  $browserVersion = $null
  while ((Get-Date) -lt $browserDeadline) {
    try {
      $browserVersion = Invoke-RestMethod -Uri "http://127.0.0.1:$browserPort/json/version" -TimeoutSec 5 -ErrorAction Stop
      if ($browserVersion.Browser -match "Chrome/") { break }
      $browserVersion = $null
    } catch {
      Start-Sleep -Seconds 2
    }
  }
  if (-not $browserVersion) {
    throw "Chromium profile opened, but its DevTools endpoint did not become ready"
  }

  $targets = Invoke-RestMethod -Uri "http://127.0.0.1:$browserPort/json/list" -TimeoutSec 10 -ErrorAction Stop
  $pageTargets = @($targets | Where-Object { $_.type -eq "page" })
  if ($pageTargets.Count -lt 1) {
    throw "Chromium started, but it did not create a browser page target"
  }

  Write-Host "NEXORA installed in: $installDir"
  Write-Host "NEXORA dashboard: HTTP $($page.StatusCode), profiles API: OK"
  Write-Host "Chromium runtime: $($browserVersion.Browser)"
  Write-Host "Chromium page targets: $($pageTargets.Count)"
  Write-Host "Installed NEXORA, dashboard, local profile creation and Chromium launch passed."
} finally {
  if ($dashboardPort -and $profileId) {
    $baseUrl = "http://127.0.0.1:$dashboardPort"
    if ($browserPort) {
      try {
        Invoke-NexoraApi -BaseUrl $baseUrl -Path "/ui/api/profiles/$profileId/close" -Method "POST" | Out-Null
      } catch {}
    }
    try {
      Invoke-NexoraApi -BaseUrl $baseUrl -Path "/ui/api/profiles/delete" -Method "POST" -Body @{ ids = @($profileId) } | Out-Null
    } catch {}
  }
  if ($app -and -not $app.HasExited) {
    Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue
  }
  Get-Process -Name "nexora-sidecar" -ErrorAction SilentlyContinue |
    Where-Object { $app -and $_.StartTime -ge $app.StartTime.AddSeconds(-2) } |
    Stop-Process -Force -ErrorAction SilentlyContinue
  Get-Process -Name "nexora-mcp" -ErrorAction SilentlyContinue |
    Stop-Process -Force -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $installDir) {
    $uninstaller = Join-Path $installDir "uninstall.exe"
    if (Test-Path -LiteralPath $uninstaller) {
      Start-Process -FilePath $uninstaller -ArgumentList @("/S") -Wait -ErrorAction SilentlyContinue
    }
  }
}
