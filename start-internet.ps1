# Mur photo - mode Internet (les invites n'ont pas besoin du Wi-Fi du PC)
# Ce script : telecharge cloudflared si besoin, lance le serveur, lance le tunnel,
# met l'adresse publique dans le QR code, puis ouvre le mur et l'administration.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Set-Location -Path $PSScriptRoot
$port = 3000

# --- Node.js (portable a cote du script, sinon installe) ---
$node = Join-Path $PSScriptRoot 'node.exe'
if (-not (Test-Path $node)) {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $cmd) {
    Write-Host ''
    Write-Host ' Node.js est introuvable. Copiez node.exe dans ce dossier (voir LISEZ-MOI.md).' -ForegroundColor Red
    exit 1
  }
  $node = $cmd.Source
}

# --- cloudflared (telecharge une seule fois) ---
$cf = Join-Path $PSScriptRoot 'cloudflared.exe'
if (-not (Test-Path $cf)) {
  Write-Host ' Telechargement de cloudflared (une seule fois)...'
  $url = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe'
  try { Invoke-WebRequest -Uri $url -OutFile $cf -UseBasicParsing }
  catch {
    if (Test-Path $cf) { Remove-Item $cf -Force }
    Write-Host ' Echec du telechargement. Verifiez la connexion internet du PC.' -ForegroundColor Red
    Write-Host " $($_.Exception.Message)"
    exit 1
  }
}

# --- Mise a jour automatique (si un depot est configure) ---
$upd = Join-Path $PSScriptRoot 'update.js'
if (Test-Path $upd) { & $node $upd --auto }

# --- Serveur (lance s'il ne tourne pas deja) ---
function Test-Server {
  try { Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/info" -TimeoutSec 2 | Out-Null; return $true } catch { return $false }
}
$serverProc = $null
$srvLog = Join-Path $env:TEMP 'murphoto-server.log'
$srvErr = Join-Path $env:TEMP 'murphoto-server-err.log'
if (-not (Test-Server)) {
  if (-not (Test-Path (Join-Path $PSScriptRoot 'server.js'))) {
    Write-Host ' server.js est introuvable : dezippez le dossier (clic droit > Extraire tout) avant de lancer.' -ForegroundColor Red
    exit 1
  }
  $serverProc = Start-Process -FilePath $node -ArgumentList '"server.js"' -WorkingDirectory $PSScriptRoot -WindowStyle Minimized `
    -RedirectStandardOutput $srvLog -RedirectStandardError $srvErr -PassThru
  for ($i = 0; $i -lt 60 -and -not (Test-Server) -and -not $serverProc.HasExited; $i++) { Start-Sleep -Milliseconds 500 }
  if (-not (Test-Server)) {
    Write-Host ' Le serveur ne demarre pas.' -ForegroundColor Red
    Write-Host " Node utilise : $node"
    Write-Host " Dossier      : $PSScriptRoot"
    foreach ($f in @($srvErr, $srvLog)) {
      if ((Test-Path $f) -and (Get-Item $f).Length -gt 0) { Write-Host " --- $f ---"; Get-Content $f | Select-Object -First 15 }
    }
    exit 1
  }
}

# --- Tunnel ---
# Ferme un ancien tunnel reste ouvert (fenetre fermee sans appuyer sur Entree)
Get-Process cloudflared -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $cf } | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500
$log = Join-Path $env:TEMP ('murphoto-tunnel-' + [guid]::NewGuid().ToString('N') + '.log')
$cfProc = Start-Process -FilePath $cf -ArgumentList "tunnel --url http://127.0.0.1:$port --no-autoupdate" `
  -RedirectStandardError $log -WindowStyle Hidden -PassThru

Write-Host ' Creation du tunnel (quelques secondes)...'
$public = $null
for ($i = 0; $i -lt 60 -and -not $public; $i++) {
  Start-Sleep -Seconds 1
  if ($cfProc.HasExited) { break }
  if (Test-Path $log) {
    $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($m) { $public = $m.Matches[0].Value }
  }
}
if (-not $public) {
  Write-Host ' Impossible d''obtenir une adresse Internet (PC sans internet ?).' -ForegroundColor Red
  if (-not $cfProc.HasExited) { Stop-Process -Id $cfProc.Id -Force }
  exit 1
}

# --- QR code = adresse publique ---
$body = @{ publicUrl = $public } | ConvertTo-Json
Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/admin/settings" -Method Post -ContentType 'application/json' -Body $body | Out-Null

Write-Host ''
Write-Host ' ============================================' -ForegroundColor Green
Write-Host '  MUR PHOTO EN LIGNE' -ForegroundColor Green
Write-Host "  Adresse invites : $public" -ForegroundColor Green
Write-Host ' ============================================' -ForegroundColor Green
Write-Host ''
Write-Host ' Le QR code du mur pointe maintenant vers cette adresse.'
Write-Host ' ATTENTION : changez le code PIN dans l''administration (1234 par defaut).'
Write-Host ''
Start-Process "http://127.0.0.1:$port/wall"
Start-Process "http://127.0.0.1:$port/admin"

Read-Host ' Appuyez sur Entree pour tout arreter'

# --- Arret propre ---
try { Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/admin/settings" -Method Post -ContentType 'application/json' -Body (@{ publicUrl = '' } | ConvertTo-Json) | Out-Null } catch {}
if (-not $cfProc.HasExited) { Stop-Process -Id $cfProc.Id -Force }
if ($serverProc -and -not $serverProc.HasExited) { Stop-Process -Id $serverProc.Id -Force }
