param([string]$Source)

$ErrorActionPreference = 'Stop'

function Get-Score([string]$v) {
  $n = [long]0
  foreach ($part in $v.Split('.')) {
    $x = 0
    [void][int]::TryParse($part, [ref]$x)
    $n = $n * 1000 + $x
  }
  return $n
}

function Add-Root([System.Collections.Generic.List[string]]$list, [string]$path) {
  if (-not $path) { return }
  $path = $path.Replace('${user_name}', $env:USERNAME).Replace('${machine_name}', $env:COMPUTERNAME)
  if (-not (Test-Path -LiteralPath $path)) {
    Write-Host "нет папки: $path"
    return
  }
  try {
    $full = [IO.Path]::GetFullPath($path).TrimEnd('\')
  } catch {
    Write-Host "не открывается: $path"
    return
  }
  if ($list.Contains($full)) { return }
  [void]$list.Add($full)
  Write-Host "смотрю: $full"
}

function Get-JsonPaths([string]$text) {
  $rx = [regex]::new('"path"\s*:\s*"((?:\\.|[^"\\])*)"')
  foreach ($m in $rx.Matches($text)) {
    $raw = $m.Groups[1].Value
    $slash = [string][char]92
    $path = $raw.Replace($slash + $slash, $slash).Replace(($slash + '/'), '/').Replace(($slash + '"'), '"')
    if ($path) { Write-Output $path }
  }
}

if (-not (Test-Path -LiteralPath (Join-Path $Source 'manifest.json'))) {
  Write-Host 'Рядом с update.bat нет папки extension.'
  exit 1
}

$roots = New-Object System.Collections.Generic.List[string]
$bases = @()
$profileShare = '\\pr-fs.vdi.rt.gslb\Profiles_PR_01\Profiles'
$profileNames = @()
if ($env:USERNAME) { $profileNames += $env:USERNAME }
if ($env:USERPROFILE) { $profileNames += (Split-Path $env:USERPROFILE -Leaf) }
$vdiProfile = $null
foreach ($name in $profileNames) {
  if (-not $name) { continue }
  $tryPath = Join-Path $profileShare $name
  if (Test-Path -LiteralPath $tryPath) {
    $vdiProfile = $tryPath
    break
  }
}
if (-not $vdiProfile -and (Test-Path -LiteralPath $profileShare) -and $env:USERNAME) {
  $match = Get-ChildItem -LiteralPath $profileShare -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -like ($env:USERNAME + '*') } |
    Select-Object -First 1
  if ($match) { $vdiProfile = $match.FullName }
}
if ($vdiProfile) {
  $bases += (Join-Path $vdiProfile 'AppData\Local')
  Write-Host "профиль VDI: $vdiProfile"
} else {
  Write-Host "профиль VDI не найден: $profileShare"
}
$bases += @($env:LOCALAPPDATA, (Join-Path $env:USERPROFILE 'AppData\Local'))
$browsers = @(
  'Google\Chrome\User Data',
  'Google\Chrome Beta\User Data',
  'Google\Chrome SxS\User Data',
  'Yandex\YandexBrowser\User Data',
  'Microsoft\Edge\User Data'
)
foreach ($base in $bases) {
  foreach ($browser in $browsers) {
    Add-Root $roots (Join-Path $base $browser)
  }
}
foreach ($reg in @(
  'HKCU:\SOFTWARE\Policies\Google\Chrome',
  'HKLM:\SOFTWARE\Policies\Google\Chrome',
  'HKCU:\SOFTWARE\Policies\YandexBrowser',
  'HKLM:\SOFTWARE\Policies\YandexBrowser'
)) {
  try {
    $dir = (Get-ItemProperty -Path $reg -Name UserDataDir -ErrorAction Stop).UserDataDir
    Add-Root $roots $dir
  } catch {}
}

$found = New-Object System.Collections.Generic.List[object]
foreach ($root in $roots) {
  $profiles = @(Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue)
  foreach ($profile in $profiles) {
    foreach ($prefName in @('Preferences', 'Secure Preferences')) {
      $file = Join-Path $profile.FullName $prefName
      if (-not (Test-Path -LiteralPath $file)) { continue }
      try {
        $text = [IO.File]::ReadAllText($file)
      } catch {
        Write-Host "не прочитался: $file"
        continue
      }
      foreach ($path in @(Get-JsonPaths $text)) {
        $manifestPath = Join-Path $path 'manifest.json'
        if (-not (Test-Path -LiteralPath $manifestPath)) { continue }
        try {
          $manifest = Get-Content -Raw -LiteralPath $manifestPath -Encoding UTF8 | ConvertFrom-Json
        } catch { continue }
        if ([string]$manifest.name -ne '2TSL toolbox') { continue }
        $found.Add([pscustomobject]@{
          Path = $path
          Version = [string]$manifest.version
        })
      }
    }
  }
}

$unique = @($found | Group-Object Path | ForEach-Object { $_.Group | Select-Object -First 1 })
Write-Host "найдено копий: $($unique.Count)"
if ($unique.Count -eq 0) {
  Write-Host 'Не нашёл установленное расширение 2TSL toolbox.'
  Write-Host 'Один раз загрузите папку extension через «Загрузить распакованное».'
  exit 1
}

$best = [long]0
foreach ($item in $unique) {
  $score = Get-Score $item.Version
  if ($score -gt $best) { $best = $score }
}
$targets = @($unique | Where-Object { (Get-Score $_.Version) -eq $best })
$updated = 0
foreach ($item in $targets) {
  $srcFull = [IO.Path]::GetFullPath($Source).TrimEnd('\')
  $destFull = [IO.Path]::GetFullPath($item.Path).TrimEnd('\')
  if ($srcFull -eq $destFull) {
    Write-Host "Уже эта копия: $destFull"
    continue
  }
  Write-Host "Обновляю $($item.Version)"
  Write-Host $destFull
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  & robocopy $srcFull $destFull /E /R:1 /W:1 /NFL /NDL /NJH /NJS | Out-Null
  $copyCode = $LASTEXITCODE
  $ErrorActionPreference = $prev
  if ($copyCode -ge 8) {
    Write-Host "Не удалось скопировать в $destFull"
    exit 1
  }
  $updated = $updated + 1
}
if ($updated -eq 0) {
  Write-Host 'Копировать некуда: загруженная копия и есть эта папка extension.'
  exit 0
}
Write-Host 'Готово. Откройте chrome://extensions и нажмите Обновить у 2TSL toolbox.'
exit 0
