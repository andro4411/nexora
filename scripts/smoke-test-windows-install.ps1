param(
  [Parameter(Mandatory = $true)]
  [string]$InstallerPath
)

$ErrorActionPreference = "Stop"
$installDir = Join-Path $env:RUNNER_TEMP "NEXORA-Smoke"
if (Test-Path -LiteralPath $installDir) {
  Remove-Item -LiteralPath $installDir -Recurse -Force
}

$installer = (Resolve-Path -LiteralPath $InstallerPath).Path
$install = Start-Process -FilePath $installer -ArgumentList @("/S", "/D=$installDir") -Wait -PassThru
if ($install.ExitCode -ne 0) {
  throw "NEXORA installer exited with code $($install.ExitCode)"
}

$required = @("aliasmode.exe", "aliasmode-sidecar.exe", "aliasmode-mcp.exe")
foreach ($file in $required) {
  $path = Join-Path $installDir $file
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw "Installed NEXORA file is missing: $file"
  }
}

$appPath = Join-Path $installDir "aliasmode.exe"
$app = Start-Process -FilePath $appPath -WorkingDirectory $installDir -PassThru
try {
  $deadline = (Get-Date).AddSeconds(45)
  $sidecarReady = $false
  while ((Get-Date) -lt $deadline) {
    $app.Refresh()
    if ($app.HasExited) {
      throw "NEXORA exited during startup with code $($app.ExitCode)"
    }
    $sidecar = Get-Process -Name "aliasmode-sidecar" -ErrorAction SilentlyContinue |
      Where-Object { $_.StartTime -ge $app.StartTime.AddSeconds(-2) } |
      Select-Object -First 1
    if ($sidecar) {
      $sidecarReady = $true
      break
    }
    Start-Sleep -Seconds 1
  }
  if (-not $sidecarReady) {
    throw "NEXORA main process stayed alive, but its sidecar did not start"
  }
  $app.Refresh()
  if ($app.HasExited) {
    throw "NEXORA exited after starting its sidecar with code $($app.ExitCode)"
  }
  if ($app.MainWindowHandle -ne 0) {
    Write-Host "NEXORA window title: $($app.MainWindowTitle)"
  }
  Write-Host "Installed NEXORA launched successfully; main process and sidecar are running."
} finally {
  if ($app -and -not $app.HasExited) {
    Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue
  }
  Get-Process -Name "aliasmode-sidecar" -ErrorAction SilentlyContinue |
    Stop-Process -Force -ErrorAction SilentlyContinue
  Get-Process -Name "aliasmode-mcp" -ErrorAction SilentlyContinue |
    Stop-Process -Force -ErrorAction SilentlyContinue
}
