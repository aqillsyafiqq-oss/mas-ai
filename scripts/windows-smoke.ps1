$ErrorActionPreference = 'Stop'

# This test uses a disposable GitHub-hosted Windows runner. It never signs the app
# or disables Windows security. Functional UI and real-note acceptance remain manual.
$config = Get-Content src-tauri/tauri.conf.json -Raw | ConvertFrom-Json
$installer = Get-ChildItem src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/*.exe | Select-Object -First 1
if (!$installer) { throw 'Installer NSIS tidak ditemukan.' }
$installPath = Join-Path $env:RUNNER_TEMP 'MasAI-smoke-install'
$dataPath = Join-Path ([Environment]::GetFolderPath('ApplicationData')) $config.identifier
$report = [ordered]@{ install = $false; launch = $false; upgrade = $false; uninstall = $false; dataPreserved = $false; note = 'Process and sentinel smoke test; no automated WebView UI assertion.' }
New-Item -ItemType Directory -Force -Path work | Out-Null

function Invoke-Installer {
  # NSIS requires /D to be last and unquoted. The runner temp path has no spaces.
  if ($installPath.Contains(' ')) { throw 'Smoke install path must have no spaces for NSIS /D parsing.' }
  $process = Start-Process -FilePath $installer.FullName -ArgumentList @('/S', "/D=$installPath") -PassThru -Wait
  if ($process.ExitCode -ne 0) { throw "Installer failed: $($process.ExitCode)" }
}

try {
  Invoke-Installer
  $app = Get-ChildItem $installPath -Filter *.exe | Where-Object Name -NotMatch 'uninstall' | Select-Object -First 1
  if (!$app) { throw 'Installed application executable not found.' }
  $report.install = $true
  $report.installedBytes = (Get-ChildItem $installPath -Recurse -File | Measure-Object Length -Sum).Sum
  $launchTimer = [Diagnostics.Stopwatch]::StartNew()
  $process = Start-Process $app.FullName -PassThru
  Start-Sleep -Seconds 8
  $process.Refresh()
  if ($process.HasExited) { throw "Application exited during startup: $($process.ExitCode)" }
  $report.launch = $true
  $report.hostWorkingSetBytesAfter8Seconds = $process.WorkingSet64
  $report.startupObservationSeconds = [Math]::Round($launchTimer.Elapsed.TotalSeconds, 2)
  $report.memoryCaveat = 'Host process only; WebView2 subprocesses excluded. This is not complete baseline memory or time-to-interactive.'
  Stop-Process -Id $process.Id -Force
  Start-Sleep -Seconds 2

  New-Item -ItemType Directory -Force -Path $dataPath | Out-Null
  $sentinel = Join-Path $dataPath 'ci-upgrade-preservation.txt'
  $sentinelText = 'Mas AI CI preservation ' + [guid]::NewGuid().ToString()
  Set-Content $sentinel $sentinelText
  Invoke-Installer
  if ((Get-Content $sentinel -Raw).Trim() -ne $sentinelText) { throw 'Upgrade changed user data sentinel.' }
  $report.upgrade = $true
  $uninstaller = Get-ChildItem $installPath -Filter *uninstall*.exe | Select-Object -First 1
  if (!$uninstaller) { throw 'Uninstaller not found.' }
  $uninstall = Start-Process -FilePath $uninstaller.FullName -ArgumentList '/S' -PassThru -Wait
  if ($uninstall.ExitCode -ne 0) { throw "Uninstall failed: $($uninstall.ExitCode)" }
  Start-Sleep -Seconds 3
  if (Test-Path $app.FullName) { throw 'Application executable remains after uninstall.' }
  $report.uninstall = $true
  if (!(Test-Path $sentinel) -or (Get-Content $sentinel -Raw).Trim() -ne $sentinelText) { throw 'Uninstall removed the data sentinel.' }
  $report.dataPreserved = $true
} catch {
  $report.error = $_.Exception.Message
  throw
} finally {
  $report | ConvertTo-Json -Depth 5 | Set-Content work/windows-smoke.json
}
