# Telecharge node.exe (Node.js portable) a cote du logiciel, avec verification de l'empreinte.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Set-Location -Path $PSScriptRoot
$base = 'https://nodejs.org/dist/latest-v22.x'
try {
  Write-Host ' Recherche de la derniere version de Node.js...'
  $sums = (Invoke-WebRequest -Uri "$base/SHASUMS256.txt" -UseBasicParsing).Content
  $line = ($sums -split "`n") | Where-Object { $_ -match 'node-v[\d.]+-win-x64\.zip\s*$' } | Select-Object -First 1
  if (-not $line) { throw 'Version Windows introuvable.' }
  $hash = ($line -split '\s+')[0].ToLower()
  $name = ($line -split '\s+')[1].Trim()
  $zip = Join-Path $env:TEMP $name
  Write-Host " Telechargement de $name (environ 30 Mo)..."
  Invoke-WebRequest -Uri "$base/$name" -OutFile $zip -UseBasicParsing
  $real = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
  if ($real -ne $hash) { Remove-Item $zip -Force; throw 'Fichier corrompu (empreinte differente).' }
  $tmp = Join-Path $env:TEMP ('node-extract-' + [guid]::NewGuid().ToString('N'))
  Expand-Archive -Path $zip -DestinationPath $tmp -Force
  $exe = Get-ChildItem -Path $tmp -Recurse -Filter node.exe | Select-Object -First 1
  Copy-Item $exe.FullName (Join-Path $PSScriptRoot 'node.exe') -Force
  Remove-Item $zip -Force; Remove-Item $tmp -Recurse -Force
  Write-Host ' node.exe installe dans ce dossier.' -ForegroundColor Green
  exit 0
} catch {
  Write-Host " Echec : $($_.Exception.Message)" -ForegroundColor Red
  Write-Host ' Telechargez node.exe a la main (voir LISEZ-MOI.md).'
  exit 1
}
