# Cree deux raccourcis sur le Bureau : "Mur photo" et "Mur photo (Internet)"
$desk = [Environment]::GetFolderPath('Desktop')
$sh = New-Object -ComObject WScript.Shell
foreach ($p in @(@('Mur photo', 'start.bat'), @('Mur photo (Internet)', 'start-internet.bat'))) {
  $l = $sh.CreateShortcut((Join-Path $desk ($p[0] + '.lnk')))
  $l.TargetPath = Join-Path $PSScriptRoot $p[1]
  $l.WorkingDirectory = $PSScriptRoot
  $l.IconLocation = "$env:SystemRoot\System32\shell32.dll,115"
  $l.Save()
}
Write-Host ' Raccourcis crees sur le Bureau.' -ForegroundColor Green
