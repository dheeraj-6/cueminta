using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class IntegrationChecks
{
    static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
    sealed class SlowHeader : MemoryStream
    {
        internal SlowHeader() : base(Encoding.ASCII.GetBytes("GET / HTTP/1.1\r\n\r\n")) {}
        public override int ReadByte(){ System.Threading.Thread.Sleep(25);return base.ReadByte(); }
    }

    internal static void TrayClick(System.Windows.Forms.NotifyIcon icon,int clicks)
    {
        const System.Reflection.BindingFlags flags=System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic;
        var type=typeof(System.Windows.Forms.NotifyIcon);
        var message=new System.Windows.Forms.Message();
        var left=System.Windows.Forms.MouseButtons.Left;
        type.GetMethod("WmMouseDown",flags).Invoke(icon,new object[]{message,left,clicks});
        type.GetMethod("WmMouseUp",flags).Invoke(icon,new object[]{message,left});
    }

    internal static bool PhoneDeadline()
    {
        using(var slow=new SlowHeader())
            return PhoneRemote.ReadHeader(slow,TimeSpan.FromMilliseconds(75))==null && slow.Position<slow.Length;
    }

    internal static async Task<bool> Phone()
    {
        var received=new TaskCompletionSource<string>();
        using(var remote=new PhoneRemote(action=>received.TrySetResult(action)))
        {
            var settings=remote.Start();
            var address=new Uri((string)settings.GetType().GetProperty("url").GetValue(settings,null));
            string image=(string)settings.GetType().GetProperty("image").GetValue(settings,null);
            if(!image.StartsWith("data:image/png;base64,"))return false;
            var page=await Send(address,"GET",null);
            if(page!=200 || await Send(new Uri(address,"/r/wrong"),"GET",null)!=404)return false;
            string token=address.Segments.Last();
            var target=new Uri(address,"/m/"+token+"/30");
            if(await Send(target,"POST",null)!=404)return false;
            if(await Send(target,"POST",address.GetLeftPart(UriPartial.Authority))!=303)return false;
            if(await Task.WhenAny(received.Task,Task.Delay(2000))!=received.Task)return false;
            return await received.Task=="30";
        }
    }

    static async Task<int> Send(Uri address,string method,string origin)
    {
        var request=(HttpWebRequest)WebRequest.Create(address);
        request.Proxy=null;request.AllowAutoRedirect=false;request.Method=method;
        if(method=="POST")request.ContentLength=0;
        if(origin!=null)request.Headers.Add("Origin",origin);
        var pending=request.GetResponseAsync();
        if(await Task.WhenAny(pending,Task.Delay(3500))!=pending){request.Abort();throw new IOException("Local remote test timed out.");}
        try{using(var response=(HttpWebResponse)await pending)return (int)response.StatusCode;}
        catch(WebException ex){using(var response=(HttpWebResponse)ex.Response)return (int)response.StatusCode;}
    }

    internal static int StartObs(string recording)
    {
        var listener=new TcpListener(IPAddress.Loopback,0);
        listener.Start();
        int port=((IPEndPoint)listener.LocalEndpoint).Port;
        Task.Run(()=>{
            try{using(var client=listener.AcceptTcpClient()) using(var stream=client.GetStream()){
                client.ReceiveTimeout=8000;
                string request=ReadHeader(stream), key=request.Split(new[]{"\r\n"},StringSplitOptions.None)
                    .First(line=>line.StartsWith("Sec-WebSocket-Key:",StringComparison.OrdinalIgnoreCase)).Split(new[]{':'},2)[1].Trim();
                string accept;
                using(var sha=SHA1.Create())accept=Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(key+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
                var header=Encoding.ASCII.GetBytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: "+accept+"\r\n\r\n");
                stream.Write(header,0,header.Length);
                SendFrame(stream,new {op=0,d=new {rpcVersion=1}});
                ReadFrame(stream);
                SendFrame(stream,new {op=2,d=new {negotiatedRpcVersion=1}});
                int tick=0;
                while(true){
                    var packet=(System.Collections.Generic.Dictionary<string,object>)Json.DeserializeObject(ReadFrame(stream));
                    var d=(System.Collections.Generic.Dictionary<string,object>)packet["d"];
                    bool record=Convert.ToString(d["requestType"])=="GetRecordStatus";
                    if(record)tick++;
                    if(record&&tick==1)SendFrame(stream,new {op=5,d=new {eventType="RecordStateChanged",eventData=new{outputState="OBS_WEBSOCKET_OUTPUT_STARTED"}}});
                    if(record&&tick==3)SendFrame(stream,new {op=5,d=new {eventType="RecordStateChanged",eventData=new{outputState="OBS_WEBSOCKET_OUTPUT_STOPPED",outputPath=recording}}});
                    SendFrame(stream,new {op=7,d=new {requestId=d["requestId"],responseData=new {
                        outputActive=tick<3,outputPaused=record&&tick==2,outputDuration=3000L
                    }}});
                }
            }}catch(IOException){}catch(SocketException){}finally{listener.Stop();}
        });
        return port;
    }

    static string ReadHeader(Stream stream)
    {
        var header=new StringBuilder();
        while(header.Length<8192){
            int b=stream.ReadByte();if(b<0)throw new IOException();
            header.Append((char)b);
            if(header.Length>=4&&header.ToString(header.Length-4,4)=="\r\n\r\n")return header.ToString();
        }
        throw new IOException();
    }
    static string ReadFrame(Stream stream)
    {
        int kind=stream.ReadByte(), flags=stream.ReadByte();
        if(kind<0||flags<0||(kind&15)!=1)throw new IOException();
        int length=flags&127;
        if(length==126)length=(stream.ReadByte()<<8)+stream.ReadByte();
        if(length>4096)throw new IOException();
        byte[] mask=new byte[4],bytes=new byte[length];
        ReadExact(stream,mask);ReadExact(stream,bytes);
        for(int i=0;i<bytes.Length;i++)bytes[i]=(byte)(bytes[i]^mask[i%4]);
        return Encoding.UTF8.GetString(bytes);
    }
    static void ReadExact(Stream stream,byte[] bytes)
    {
        for(int position=0;position<bytes.Length;){
            int count=stream.Read(bytes,position,bytes.Length-position);
            if(count<1)throw new IOException();
            position+=count;
        }
    }
    static void SendFrame(Stream stream,object packet)
    {
        var bytes=Encoding.UTF8.GetBytes(Json.Serialize(packet));
        stream.WriteByte(129);
        if(bytes.Length<126)stream.WriteByte((byte)bytes.Length);
        else{stream.WriteByte(126);stream.WriteByte((byte)(bytes.Length>>8));stream.WriteByte((byte)bytes.Length);}
        stream.Write(bytes,0,bytes.Length);
    }
}





internal sealed partial class StudioShell
{
    bool TestMediaRanges()
    {
        const int longRange = 5 * 1024 * 1024;
        const int fileLength = longRange + 123;
        string path = Path.Combine(staging,"test-media-range.webm");
        using (var file = File.Create(path))
        {
            file.SetLength(fileLength);
            file.Position = 123;
            file.WriteByte(23);
            file.Position = fileLength-1;
            file.WriteByte(42);
        }
        try
        {
            var range = OpenLocalMedia(path,"bytes=-"+longRange,false);
            using (var content = range.Content)
            {
                if (range.Status != 206 || content == null || content.Length != longRange ||
                    !range.Headers.Contains("Content-Range: bytes 123-"+(fileLength-1)+"/"+fileLength) ||
                    content.ReadByte() != 23 || content.Seek(-1,SeekOrigin.End) != longRange-1 ||
                    content.ReadByte() != 42 || content.ReadByte() != -1) return false;
            }
            var requested = OpenLocalMedia(path,"bytes=123-"+(fileLength-1),true);
            return requested.Status == 206 && requested.Content == null &&
                requested.Headers.Contains("Content-Length: "+longRange) &&
                OpenLocalMedia(path,"bytes="+fileLength+"-",false).Status == 416;
        }
        finally { File.Delete(path); }
    }
}
