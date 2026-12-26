param(
  [Parameter(Mandatory = $true)]
  [string]$InstallerPath
)

$ErrorActionPreference = "Stop"
$installDir = Join-Path $env:ProgramFiles "NEXORA"

if (Test-Path -LiteralPath $installDir) {
  throw "Smoke-test target already exists; refusing to remove it: $installDir"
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

$appPath = Join-Path $installDir "nexora.exe"
$app = Start-Process -FilePath $appPath -WorkingDirectory $installDir -PassThru
try {
  $deadline = (Get-Date).AddSeconds(60)
  $sidecarReady = $false
  $windowReady = $false

  while ((Get-Date) -lt $deadline) {
    $app.Refresh()
    if ($app.HasExited) {
      throw "NEXORA exited during startup with code $($app.ExitCode)"
    }

    if (-not $sidecarReady) {
      $sidecar = Get-Process -Name "nexora-sidecar" -ErrorAction SilentlyContinue |
        Where-Object { $_.StartTime -ge $app.StartTime.AddSeconds(-2) } |
        Select-Object -First 1
      $sidecarReady = $null -ne $sidecar
    }

    if (-not $windowReady -and $app.MainWindowHandle -ne 0) {
      $windowReady = [NexoraWindowProbe]::IsWindowVisible($app.MainWindowHandle)
    }

    if ($sidecarReady -and $windowReady) {
      break
    }
    Start-Sleep -Seconds 1
  }

  $app.Refresh()
  if ($app.HasExited) {
    throw "NEXORA exited after startup with code $($app.ExitCode)"
  }
  if (-not $sidecarReady) {
    throw "NEXORA main process stayed alive, but its local browser service did not start"
  }
  if (-not $windowReady) {
    throw "NEXORA did not create a visible main window"
  }

  Write-Host "NEXORA installed in: $installDir"
  Write-Host "NEXORA visible window title: $($app.MainWindowTitle)"
  Write-Host "Installed NEXORA launched; main window and local service are running."
} finally {
  if ($app -and -not $app.HasExited) {
    Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue
  }
  Get-Process -Name "nexora-sidecar" -ErrorAction SilentlyContinue |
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
