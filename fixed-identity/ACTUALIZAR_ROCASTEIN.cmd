@echo off
setlocal
set "ROCA_PATCH_SELF=%~f0"
powershell.exe -NoLogo -NoProfile -STA -Command "$ErrorActionPreference='Stop'; $source=[IO.File]::ReadAllText($env:ROCA_PATCH_SELF); $marker='#'+'---ROCA-PS---'; $start=$source.IndexOf($marker); if($start -lt 0){throw 'Actualizador incompleto'}; & ([scriptblock]::Create($source.Substring($start+$marker.Length)))"
if errorlevel 1 pause
exit /b %errorlevel%
#---ROCA-PS---
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.IO.Compression.FileSystem

$expectedHash='@@HASH@@'
$expectedVersion=[version]'@@VERSION@@'
$root=Join-Path $env:LOCALAPPDATA 'ROCASTEINUniversal'
$installed=Join-Path $root 'extension'
$zip=Join-Path (Split-Path -Parent $env:ROCA_PATCH_SELF) 'ROCASTEIN_actualizacion.zip'
$lock=[System.Threading.Mutex]::new($false,'Local\ROCASTEINUniversalUpdater')
$locked=$false
$work=$null

function Message($text,$icon='Information') {
  [void][System.Windows.Forms.MessageBox]::Show($text,'Actualizador ROCASTEIN','OK',$icon)
}

try {
  $locked=$lock.WaitOne(0)
  if(-not $locked){throw 'Hay otra actualizacion en curso.'}
  foreach($folder in @($root,$installed)){
    if(-not (Test-Path -LiteralPath $folder -PathType Container)){throw 'No se encontro la instalacion Universal habitual.'}
    if((Get-Item -LiteralPath $folder -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Esta ruta de instalacion no es compatible.'}
  }
  if(-not (Test-Path -LiteralPath $zip -PathType Leaf)){throw 'Extrae todos los archivos del ZIP primero.'}
  if((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expectedHash){throw 'El paquete no coincide con la verificacion de integridad.'}
  $before=[IO.File]::ReadAllText((Join-Path $installed 'manifest.json'))|ConvertFrom-Json
  if([version]$before.version -gt $expectedVersion){throw 'Ya tienes una version posterior.'}
  $choice=[System.Windows.Forms.MessageBox]::Show('Guarda tu trabajo y cierra las pestanas de WebCeph antes de continuar.','Actualizador ROCASTEIN','OKCancel','Question')
  if($choice -ne 'OK'){exit 0}

  $id=[guid]::NewGuid().ToString('N')
  $work=Join-Path $root ('patch-'+$id)
  $backup=Join-Path $root ('backup-'+$before.version+'-'+$id)
  [IO.Compression.ZipFile]::ExtractToDirectory($zip,$work)
  $staged=Join-Path $work 'guia_rocabado_chrome'
  $after=[IO.File]::ReadAllText((Join-Path $staged 'manifest.json'))|ConvertFrom-Json
  if([version]$after.version -ne $expectedVersion -or $before.key -cne $after.key -or $before.oauth2.client_id -cne $after.oauth2.client_id){
    throw 'La identidad del paquete no coincide con ROCASTEIN Universal.'
  }
  [IO.Directory]::Move($installed,$backup)
  try {
    [IO.Directory]::Move($staged,$installed)
  } catch {
    [IO.Directory]::Move($backup,$installed)
    throw
  }
  Message ('Actualizado a '+$after.version+'. En chrome://extensions, pulsa Recargar en ROCASTEIN Universal y vuelve a abrir WebCeph.')
} catch {
  Message $_.Exception.Message 'Warning'
  exit 1
} finally {
  if($work -and (Test-Path -LiteralPath $work)){Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue}
  if($locked){$lock.ReleaseMutex()}
  $lock.Dispose()
}
