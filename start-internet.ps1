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
    Write-Host ' Node.js est introuvable : telechargement automatique...'
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'telecharger-node.ps1')
    if (Test-Path $node) { $cmd = $null } else {
      Write-Host ' Impossible d''obtenir Node.js. Copiez node.exe dans ce dossier (voir LISEZ-MOI.md).' -ForegroundColor Red
      exit 1
    }
  } else { $node = $cmd.Source }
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
# Option : tunnel a adresse FIXE (compte Cloudflare + nom de domaine). Mettez le jeton dans
# tunnel-token.txt et l'adresse (https://...) dans tunnel-url.txt : le QR code ne change plus jamais.
$tokenFile = Join-Path $PSScriptRoot 'tunnel-token.txt'
$urlFile = Join-Path $PSScriptRoot 'tunnel-url.txt'
$fixed = (Test-Path $tokenFile) -and (Test-Path $urlFile)

function Start-Tunnel {
  # Ferme un ancien tunnel reste ouvert (fenetre fermee sans appuyer sur Entree)
  Get-Process cloudflared -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $cf } | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 500
  $log = Join-Path $env:TEMP ('murphoto-tunnel-' + [guid]::NewGuid().ToString('N') + '.log')
  if ($fixed) {
    $tok = (Get-Content $tokenFile -Raw).Trim()
    $p = Start-Process -FilePath $cf -ArgumentList "tunnel --no-autoupdate run --token $tok" -RedirectStandardError $log -WindowStyle Hidden -PassThru
    Start-Sleep -Seconds 4
    if ($p.HasExited) { return @{ proc = $p; url = $null } }
    return @{ proc = $p; url = (Get-Content $urlFile -Raw).Trim().TrimEnd('/') }
  }
  $p = Start-Process -FilePath $cf -ArgumentList "tunnel --url http://127.0.0.1:$port --no-autoupdate" -RedirectStandardError $log -WindowStyle Hidden -PassThru
  $url = $null
  for ($i = 0; $i -lt 60 -and -not $url; $i++) {
    Start-Sleep -Seconds 1
    if ($p.HasExited) { break }
    if (Test-Path $log) {
      $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($m) { $url = $m.Matches[0].Value }
    }
  }
  return @{ proc = $p; url = $url }
}

Write-Host ' Creation du tunnel (quelques secondes)...'
$t = Start-Tunnel
$cfProc = $t.proc
$public = $t.url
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
Write-Host ' ATTENTION : changez le code PIN dans l''administration (1234 par defaut) : sinon l''administration est refusee depuis un telephone.'
Write-Host " Page du QR code a imprimer : http://127.0.0.1:$port/qr"
Write-Host ''
Start-Process "http://127.0.0.1:$port/wall"
Start-Process "http://127.0.0.1:$port/admin"

Write-Host ' Appuyez sur Entree pour tout arreter. (Le serveur et le tunnel sont surveilles et relances automatiquement.)'
$fails = 0
while ($true) {
  Start-Sleep -Seconds 5
  try { if ([Console]::KeyAvailable -and [Console]::ReadKey($true).Key -eq 'Enter') { break } } catch { }
  # Serveur : relance s'il ne repond plus
  if (Test-Server) { $fails = 0 } else {
    $fails++
    if ($fails -ge 2) {
      Write-Host ' Serveur arrete : relance...' -ForegroundColor Yellow
      if ($serverProc -and -not $serverProc.HasExited) { Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue }
      $serverProc = Start-Process -FilePath $node -ArgumentList '"server.js"' -WorkingDirectory $PSScriptRoot -WindowStyle Minimized -RedirectStandardOutput $srvLog -RedirectStandardError $srvErr -PassThru
      for ($i = 0; $i -lt 40 -and -not (Test-Server); $i++) { Start-Sleep -Milliseconds 500 }
      try { Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/admin/settings" -Method Post -ContentType 'application/json' -Body (@{ publicUrl = $public } | ConvertTo-Json) | Out-Null } catch { }
      $fails = 0
    }
  }
  # Tunnel : relance s'il s'est coupe (l'adresse peut alors changer : le QR du mur se met a jour)
  if ($cfProc.HasExited) {
    Write-Host ' Tunnel coupe : relance...' -ForegroundColor Yellow
    $t = Start-Tunnel
    if ($t.url) {
      $cfProc = $t.proc; $public = $t.url
      try { Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/admin/settings" -Method Post -ContentType 'application/json' -Body (@{ publicUrl = $public } | ConvertTo-Json) | Out-Null } catch { }
      Write-Host "  Nouvelle adresse invites : $public" -ForegroundColor Green
    }
  }
}

# --- Arret propre ---
try { Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/admin/settings" -Method Post -ContentType 'application/json' -Body (@{ publicUrl = '' } | ConvertTo-Json) | Out-Null } catch {}
if (-not $cfProc.HasExited) { Stop-Process -Id $cfProc.Id -Force }
if ($serverProc -and -not $serverProc.HasExited) { Stop-Process -Id $serverProc.Id -Force }
