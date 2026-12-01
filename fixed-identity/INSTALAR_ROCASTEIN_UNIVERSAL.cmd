@echo off
setlocal
set "ROCA_SETUP_SELF=%~f0"
powershell.exe -NoLogo -NoProfile -STA -Command "$ErrorActionPreference='Stop'; $s=[IO.File]::ReadAllText($env:ROCA_SETUP_SELF); $mark='#'+'---ROCA-PS---'; $i=$s.IndexOf($mark,[StringComparison]::Ordinal); if($i -lt 0){throw 'Archivo incompleto'}; & ([scriptblock]::Create($s.Substring($i+$mark.Length)))"
if errorlevel 1 pause
exit /b %errorlevel%
#---ROCA-PS---
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.Net.ServicePointManager]::SecurityProtocol=[System.Net.SecurityProtocolType]::Tls12
$root=Join-Path $env:LOCALAPPDATA 'ROCASTEINUniversal'
$target=Join-Path $root 'extension'
$exe=Join-Path $root 'RocaHost.exe'
$nativeManifest=Join-Path $root 'native-host.json'
$origin='chrome-extension://mebhddhipdiaojljkgggecagpbnajdgg/'
$key='MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtKFIG9pzarpgT580B+KEIuxRuxn6bCc2onzpNQsPXpjC2PK/uotUb9lKfJ7CUxJ4/PxriF8Fvm6J4Gm2o6fTRUOKbdaFbKNuPBmReeNgZBjEzaVGyzX5LmRcSydnjkLPbHyDHNMsUkKOg4ORefRQfIDT9pFu369AjBayeXn8JqnD3/haGJwJvUq86oCwXXAlwhNl0x2boT/Bv2CuSXHaYV0QqF/EDCxw5cCRhwuLy6rfWOXx0s2vKxycMvt6G8/ihzLfUbBsBcgnOIQ2o3mYkaqJ42E6A8H6T3VrhFTnn6gFvEq076SZeVLBqM0JIq9sBwIDyED1tukXx1cExGpBYwIDAQAB'
$client='801541495756-3h6thdt13c5qeqgh6ier1g2dldv2pi6h.apps.googleusercontent.com'
$expected='5384c75c2113013959b491d3ab097e8c38da38b58a6672889de404b41c46b4c3'
$base='https://raw.githubusercontent.com/rammss10/rocastein/main/'
$utf8=New-Object System.Text.UTF8Encoding($false)
$work=$null
$nl=[Environment]::NewLine
function Msg($s,$kind='Information'){[void][System.Windows.Forms.MessageBox]::Show($s,'ROCASTEIN Universal','OK',$kind)}
function ValidateManifest($path){
 $m=[IO.File]::ReadAllText((Join-Path $path 'manifest.json'))|ConvertFrom-Json
 if($m.name -ne ('Gu'+[char]0x00ED+'a Rocabado para WebCeph') -or $m.key -cne $key -or $m.oauth2.client_id -cne $client -or [version]$m.version -lt [version]'5.8.2.0'){throw 'Identidad de Universal incorrecta.'}
 foreach($f in @('background.js','popup.js','popup.html','content.js','update.js','sync-bg.js','migration-core.js')){if(-not(Test-Path -LiteralPath (Join-Path $path $f) -PathType Leaf)){throw "Falta $f"}}
}
try {
 if([System.Windows.Forms.MessageBox]::Show("Instalar ROCASTEIN Universal en una carpeta nueva. No se borrara la extension anterior ni sus datos. Guarda y cierra las pestanas de WebCeph antes de continuar.",'ROCASTEIN Universal','OKCancel','Question') -ne 'OK'){exit 0}
 if(Test-Path -LiteralPath $root){if((Get-Item -LiteralPath $root).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Ruta no permitida.'}}
 [void][IO.Directory]::CreateDirectory($root)
 if(Test-Path -LiteralPath $target){
  if((Get-Item -LiteralPath $target).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Ruta no permitida.'}
  ValidateManifest $target
  if(-not(Test-Path -LiteralPath $exe -PathType Leaf)){throw 'Instalacion universal incompleta. No se modificara.'}
 }else{
  if(Test-Path -LiteralPath $exe){throw 'Existe una configuracion previa sin extension. No se modificara.'}
  $work=Join-Path $root ('setup-'+[guid]::NewGuid().ToString('N'))
  [void][IO.Directory]::CreateDirectory($work)
  $zip=Join-Path $work 'package.zip';$stage=Join-Path $work 'extension'
  [void][IO.Directory]::CreateDirectory($stage)
  Invoke-WebRequest -Uri ($base+'Guia_Rocabado_Chrome_v5.8.2.0.zip') -UseBasicParsing -OutFile $zip -TimeoutSec 90
  if((Get-Item -LiteralPath $zip).Length -gt 20MB -or (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expected){throw 'SHA-256 o tamano incorrecto.'}
  $archive=[IO.Compression.ZipFile]::OpenRead($zip)
  try{
   $seen=@{};$total=0L
   if($archive.Entries.Count -gt 500){throw 'Demasiados archivos.'}
   foreach($entry in $archive.Entries){
    $path=$entry.FullName;if($path -eq 'guia_rocabado_chrome/'){continue}
    if($path -notmatch '^guia_rocabado_chrome/[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*/?$'){throw 'Ruta insegura.'}
    $rel=$path.Substring('guia_rocabado_chrome/'.Length).TrimEnd('/')
    foreach($part in ($rel -split '/')){if($part -eq '.' -or $part -eq '..' -or $part.EndsWith('.')){throw 'Ruta insegura.'}}
    if($seen.ContainsKey($rel)){throw 'Entrada duplicada.'};$seen[$rel]=$true
    $dest=Join-Path $stage ($rel.Replace('/','\'))
    if($path.EndsWith('/')){[void][IO.Directory]::CreateDirectory($dest);continue}
    $total+=$entry.Length;if($entry.Length -gt 20MB -or $total -gt 100MB){throw 'Paquete demasiado grande.'}
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $dest))
    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$dest,$false)
   }
  }finally{$archive.Dispose()}
  ValidateManifest $stage
  $source=@'
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
internal static class RocaHost {
 const string Origin = "chrome-extension://mebhddhipdiaojljkgggecagpbnajdgg/";
 const string Key = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtKFIG9pzarpgT580B+KEIuxRuxn6bCc2onzpNQsPXpjC2PK/uotUb9lKfJ7CUxJ4/PxriF8Fvm6J4Gm2o6fTRUOKbdaFbKNuPBmReeNgZBjEzaVGyzX5LmRcSydnjkLPbHyDHNMsUkKOg4ORefRQfIDT9pFu369AjBayeXn8JqnD3/haGJwJvUq86oCwXXAlwhNl0x2boT/Bv2CuSXHaYV0QqF/EDCxw5cCRhwuLy6rfWOXx0s2vKxycMvt6G8/ihzLfUbBsBcgnOIQ2o3mYkaqJ42E6A8H6T3VrhFTnn6gFvEq076SZeVLBqM0JIq9sBwIDyED1tukXx1cExGpBYwIDAQAB";
 const string Client = "801541495756-3h6thdt13c5qeqgh6ier1g2dldv2pi6h.apps.googleusercontent.com";
 const string Root = "https://raw.githubusercontent.com/rammss10/rocastein/main/";
 static readonly string Home = AppDomain.CurrentDomain.BaseDirectory;
 static readonly string Target = Path.Combine(Home, "extension");
 static readonly JavaScriptSerializer Json = new JavaScriptSerializer {MaxJsonLength=1048576};
 static IDictionary<string,object> Obj(string s) { return Json.Deserialize<Dictionary<string,object>>(s); }
 static string Str(IDictionary<string,object> o,string k) { object x; return o.TryGetValue(k,out x) ? x as string : null; }
 static void Require(bool v,string s) { if(!v) throw new InvalidDataException(s); }
 static Version Manifest(string path) {
   Require(Directory.Exists(path)&& (File.GetAttributes(path)&FileAttributes.ReparsePoint)==0,"Carpeta no valida.");
   var m=Obj(File.ReadAllText(Path.Combine(path,"manifest.json"),Encoding.UTF8));
   Require(Str(m,"name")=="Gu\u00eda Rocabado para WebCeph" && Str(m,"key")==Key,"Identidad universal incorrecta.");
   object raw; Require(m.TryGetValue("oauth2",out raw)&&raw is IDictionary<string,object>,"OAuth ausente.");
   Require(Str((IDictionary<string,object>)raw,"client_id")==Client,"Cliente OAuth incorrecto.");
   Version v; if(!Version.TryParse(Str(m,"version"),out v)||v<new Version("5.8.2.0"))throw new InvalidDataException("Version incorrecta.");
   foreach(string name in new[]{"background.js","popup.js","popup.html","content.js","update.js","sync-bg.js","migration-core.js"}) Require(File.Exists(Path.Combine(path,name)),"Falta "+name);
   return v;
 }
 static byte[] Download(string url,int maximum) {
   var req=(HttpWebRequest)WebRequest.Create(url);req.AllowAutoRedirect=false;req.Timeout=60000;req.ReadWriteTimeout=60000;req.UserAgent="ROCASTEIN-Universal";
   using(var res=(HttpWebResponse)req.GetResponse()) { Require(res.StatusCode==HttpStatusCode.OK,"Descarga rechazada.");Require(res.ContentLength<=maximum,"Descarga demasiado grande.");
      using(var input=res.GetResponseStream())using(var output=new MemoryStream()) {byte[] buffer=new byte[8192];int n;while((n=input.Read(buffer,0,buffer.Length))>0){Require(output.Length+n<=maximum,"Descarga demasiado grande.");output.Write(buffer,0,n);}return output.ToArray();}
   }
 }
 static string Hash(byte[] b) {using(var s=SHA256.Create()) return BitConverter.ToString(s.ComputeHash(b)).Replace("-","").ToLowerInvariant();}
 static void Extract(byte[] zip,string dir) {
   Directory.CreateDirectory(dir);var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);long total=0;
   using(var stream=new MemoryStream(zip))using(var archive=new ZipArchive(stream,ZipArchiveMode.Read)) {
    Require(archive.Entries.Count<=500,"Demasiados archivos.");
    foreach(var entry in archive.Entries){string path=entry.FullName;if(path=="guia_rocabado_chrome/")continue;
     Require(Regex.IsMatch(path,@"^guia_rocabado_chrome/[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*/?$"),"Ruta insegura.");
     string rel=path.Substring("guia_rocabado_chrome/".Length).TrimEnd('/');
     foreach(string part in rel.Split('/')) Require(part!="."&&part!=".."&&!part.EndsWith("."),"Ruta insegura.");
     string dst=Path.Combine(dir,rel.Replace('/',Path.DirectorySeparatorChar));Require(seen.Add(rel),"Entrada duplicada.");
     if(path.EndsWith("/")){Directory.CreateDirectory(dst);continue;}
     total+=entry.Length;Require(entry.Length<=20*1024*1024 && total<=100*1024*1024,"Paquete demasiado grande.");
     Directory.CreateDirectory(Path.GetDirectoryName(dst));
     using(var input=entry.Open())using(var output=new FileStream(dst,FileMode.CreateNew,FileAccess.Write)) {byte[] buffer=new byte[8192];long count=0;int n;while((n=input.Read(buffer,0,buffer.Length))>0){count+=n;Require(count<=entry.Length,"Tamano de entrada incorrecto.");output.Write(buffer,0,n);}Require(count==entry.Length,"Archivo incompleto.");}
    }
   }
 }
 static object Update() {
   Version local=Manifest(Target);var cat=Obj(Encoding.UTF8.GetString(Download(Root+"latest-universal.json?nocache="+DateTime.UtcNow.Ticks,65536)));
   string v=Str(cat,"version"),file=Str(cat,"file"),sha=Str(cat,"sha256");Version remote;
   if(v==null||!Regex.IsMatch(v,@"^\d+\.\d+\.\d+\.\d+$")||!Version.TryParse(v,out remote))throw new InvalidDataException("Catalogo invalido.");
   Require(remote>=new Version("5.8.2.0")&&file=="Guia_Rocabado_Chrome_v"+v+".zip"&&sha!=null&&Regex.IsMatch(sha,@"^[a-fA-F0-9]{64}$"),"Catalogo universal invalido.");
   if(remote<=local)return new {ok=true,changed=false,version=local.ToString(),message="Ya tienes la ultima version universal."};
   byte[] zip=Download(Root+file,20*1024*1024);Require(String.Equals(Hash(zip),sha,StringComparison.OrdinalIgnoreCase),"SHA-256 no coincide.");
   string stage=Path.Combine(Home,"stage-"+Guid.NewGuid().ToString("N")),backup=Path.Combine(Home,"backup-"+local+"-"+Guid.NewGuid().ToString("N"));
   try{Extract(zip,stage);Require(Manifest(stage)==remote,"Version del ZIP incorrecta.");Directory.Move(Target,backup);try{Directory.Move(stage,Target);}catch{if(!Directory.Exists(Target))Directory.Move(backup,Target);throw;}return new {ok=true,changed=true,version=v,message="Actualizacion universal instalada."};}
   finally{if(Directory.Exists(stage))Directory.Delete(stage,true);}
 }
 static byte[] ReadExact(Stream s,int len) {byte[] b=new byte[len];int o=0,n;while(o<len){n=s.Read(b,o,len-o);if(n==0)throw new EndOfStreamException();o+=n;}return b;}
 static void Main(string[] args) {
   var input=Console.OpenStandardInput();var output=Console.OpenStandardOutput();object result;
   try{Require(args.Length>0&&args[0]==Origin,"Origen no autorizado.");ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;int len=BitConverter.ToInt32(ReadExact(input,4),0);Require(len>0&&len<=65536,"Mensaje invalido.");var msg=Obj(Encoding.UTF8.GetString(ReadExact(input,len)));string action=Str(msg,"action");
    if(action=="ping")result=new {ok=true,version=Manifest(Target).ToString()};else if(action=="update"){using(var mutex=new System.Threading.Mutex(false,"Local\\ROCASTEINUniversalUpdater")){Require(mutex.WaitOne(0),"Actualizacion en curso.");try{result=Update();}finally{mutex.ReleaseMutex();}}}else throw new InvalidDataException("Accion no admitida.");
   }catch(Exception ex){result=new {ok=false,message=ex.Message};}
   byte[] payload=Encoding.UTF8.GetBytes(Json.Serialize(result));byte[] header=BitConverter.GetBytes(payload.Length);output.Write(header,0,4);output.Write(payload,0,payload.Length);output.Flush();
 }
}

'@
  $newExe=Join-Path $work 'RocaHost.exe'
  Add-Type -TypeDefinition $source -Language CSharp -OutputAssembly $newExe -OutputType ConsoleApplication -ReferencedAssemblies @('System.dll','System.Core.dll','System.Web.Extensions.dll','System.IO.Compression.dll','System.IO.Compression.FileSystem.dll')
  if(-not(Test-Path -LiteralPath $newExe -PathType Leaf)){throw 'No se pudo crear el actualizador nativo.'}
  Move-Item -LiteralPath $newExe -Destination $exe
  try{Move-Item -LiteralPath $stage -Destination $target}catch{Remove-Item -LiteralPath $exe -Force;throw}
 }
 $native=@{name='com.rocastein.universal';description='ROCASTEIN Universal updater';path=$exe;type='stdio';allowed_origins=@($origin)}
 [IO.File]::WriteAllText($nativeManifest,($native|ConvertTo-Json -Depth 5),$utf8)
 $reg='HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.rocastein.universal'
 [void](New-Item -Path $reg -Force)
 Set-Item -Path $reg -Value $nativeManifest
 [System.Windows.Forms.Clipboard]::SetText($target)
 Msg ("Universal listo. La ruta de la extension se copio al portapapeles."+$nl+$nl+"En Chrome abre chrome://extensions, activa Modo desarrollador, pulsa Cargar descomprimida y pega la ruta con Ctrl+V."+$nl+$nl+"NO desinstales ROCASTEIN anterior. Abre ambas extensiones solo para transferir el aprendizaje."+$nl+$nl+"Ruta: "+$target)
 Start-Process explorer.exe -ArgumentList ('"'+$target+'"')
 exit 0
}catch{Msg ("No se completo: "+$_.Exception.Message) 'Warning';exit 1}
finally{if($work -and (Test-Path -LiteralPath $work)){Remove-Item -LiteralPath $work -Recurse -Force}}
