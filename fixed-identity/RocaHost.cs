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
