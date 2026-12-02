using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using QRCoder;

internal sealed class PhoneRemote : IDisposable
{
    readonly Action<string> onMark;
    readonly SemaphoreSlim clients = new SemaphoreSlim(4);
    TcpListener listener;
    Timer expiryTimer;
    long lastMark;

    internal PhoneRemote(Action<string> onMark) { this.onMark=onMark; }

    internal object Start()
    {
        Stop();
        var address = NetworkInterface.GetAllNetworkInterfaces()
            .Where(n=>n.OperationalStatus==OperationalStatus.Up && n.NetworkInterfaceType!=NetworkInterfaceType.Loopback && n.NetworkInterfaceType!=NetworkInterfaceType.Tunnel)
            .OrderByDescending(n=>n.NetworkInterfaceType==NetworkInterfaceType.Wireless80211)
            .SelectMany(n=>n.GetIPProperties().UnicastAddresses)
            .Select(n=>n.Address).FirstOrDefault(IsPrivate);
        if(address==null)throw new InvalidOperationException("Connect this computer to a private local network first.");
        var random=new byte[24];
        using(var rng=RandomNumberGenerator.Create())rng.GetBytes(random);
        string token=Convert.ToBase64String(random).Replace('+','-').Replace('/','_').TrimEnd('=');
        var server=new TcpListener(address,0);
        server.Start(6);
        listener=server;
        int port=((IPEndPoint)server.LocalEndpoint).Port;
        string authority=address+":"+port;
        string url="http://"+authority+"/r/"+token;
        var expires=DateTime.UtcNow.AddHours(4);
        try
        {
            string image;
            using(var generator=new QRCodeGenerator())
            using(var data=generator.CreateQrCode(url,QRCodeGenerator.ECCLevel.M))
            using(var qr=new PngByteQRCode(data))
                image="data:image/png;base64,"+Convert.ToBase64String(qr.GetGraphic(5));
            expiryTimer = new Timer(_=>{
                if(ReferenceEquals(Interlocked.CompareExchange(ref listener,null,server),server))server.Stop();
            },null,expires-DateTime.UtcNow,Timeout.InfiniteTimeSpan);
            Accept(server,authority,token,expires);
            return new {url,image,expires=expires.ToString("o")};
        }
        catch { Stop(); throw; }
    }

    internal void Stop()
    {
        var timer=Interlocked.Exchange(ref expiryTimer,null);
        if(timer!=null)timer.Dispose();
        var server=Interlocked.Exchange(ref listener,null);
        if(server!=null)server.Stop();
    }

    public void Dispose() { Stop(); }

    static bool IsPrivate(IPAddress address)
    {
        if(address.AddressFamily!=AddressFamily.InterNetwork)return false;
        var bytes=address.GetAddressBytes();
        return bytes[0]==10 || (bytes[0]==192&&bytes[1]==168) || (bytes[0]==172&&bytes[1]>=16&&bytes[1]<=31);
    }

    async void Accept(TcpListener server,string authority,string token,DateTime expires)
    {
        try
        {
            while(ReferenceEquals(server,listener))
            {
                var client=await server.AcceptTcpClientAsync().ConfigureAwait(false);
                if(!clients.Wait(0)){client.Close();continue;}
                var request=Task.Run(()=>{
                    try{using(client) Serve(client,server,authority,token,expires);}
                    catch(IOException){}
                    catch(SocketException){}
                    finally{clients.Release();}
                });
            }
        }
        catch(ObjectDisposedException){}
        catch(SocketException){}
        catch(InvalidOperationException){}
    }

    void Serve(TcpClient client,TcpListener server,string authority,string token,DateTime expires)
    {
        client.ReceiveTimeout=2300;client.SendTimeout=2300;
        using(var stream=client.GetStream())
        {
            string header=ReadHeader(stream,TimeSpan.FromMilliseconds(2300));
            if(header==null)return;
            var lines=header.Split(new[]{"\r\n"},StringSplitOptions.None);
            var request=lines[0].Split(' ');
            var fields=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
            foreach(var line in lines.Skip(1))
            {
                int colon=line.IndexOf(':');
                if(colon>0) fields[line.Substring(0,colon)]=line.Substring(colon+1).Trim();
            }
            string host,origin;
            if(request.Length!=3||!fields.TryGetValue("Host",out host)||host!=authority||DateTime.UtcNow>=expires||
                !ReferenceEquals(server,listener))
            { Reply(stream,404,"Unavailable");return; }
            string page="/r/"+token;
            if(request[0]=="GET"&&(request[1]==page||request[1]==page+"?saved=1"))
            { Reply(stream,200,Page(token,request[1].EndsWith("?saved=1")));return; }
            if(request[0]=="POST" && request[1].StartsWith("/m/"+token+"/",StringComparison.Ordinal) &&
                fields.TryGetValue("Origin",out origin)&&origin=="http://"+authority)
            {
                string action=request[1].Substring(4+token.Length);
                if(!new[]{"mark","30","60","90"}.Contains(action)){Reply(stream,404,"Unavailable");return;}
                long now=DateTime.UtcNow.Ticks, previous=Interlocked.Read(ref lastMark);
                if(now-previous<TimeSpan.TicksPerSecond/2 || Interlocked.CompareExchange(ref lastMark,now,previous)!=previous)
                { Reply(stream,429,"Wait briefly before marking again.");return; }
                onMark(action);
                Reply(stream,303,"Marker sent",page+"?saved=1");
                return;
            }
            Reply(stream,404,"Unavailable");
        }
    }

    internal static string ReadHeader(Stream stream,TimeSpan timeout)
    {
        var buffer=new byte[4096];int size=0, mark=0;
        byte[] end={13,10,13,10};
        var elapsed=Stopwatch.StartNew();
        while(size<buffer.Length){
            var remaining=timeout-elapsed.Elapsed;
            if(remaining<=TimeSpan.Zero)return null;
            if(stream.CanTimeout)stream.ReadTimeout=Math.Max(1,(int)Math.Ceiling(remaining.TotalMilliseconds));
            int value=stream.ReadByte();
            if(elapsed.Elapsed>=timeout)return null;
            if(value<0)return null;
            buffer[size++]=(byte)value;
            mark=value==end[mark]?mark+1:value==end[0]?1:0;
            if(mark==4)return Encoding.ASCII.GetString(buffer,0,size-4);
        }
        return null;
    }

    static string Page(string token,bool saved)
    {
        return "<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><title>CueMinta Remote</title>"+
            "<style>body{background:#17191d;color:#f5f5f7;font:16px system-ui;margin:2rem auto;max-width:25rem;padding:0 1rem}"+
            "button{display:block;background:#c91b42;color:#fff;border:0;border-radius:.6rem;padding:1rem;width:100%;font:inherit;margin:.6rem 0}</style>"+
            "<h1>CueMinta Remote</h1><p>"+(saved?"Marker request sent to Studio.":"Leave CueMinta Studio open with a YouTube or OBS session active.")+
            "</p><form method='post'><button formaction='/m/"+token+"/mark'>Mark now</button><button formaction='/m/"+token+
            "/30'>Last 30 seconds</button><button formaction='/m/"+token+"/60'>Last 60 seconds</button><button formaction='/m/"+token+"/90'>Last 90 seconds</button></form>";
    }

    static void Reply(NetworkStream stream,int status,string text,string location=null)
    {
        byte[] data=Encoding.UTF8.GetBytes(text);
        string description=status==200?"OK":status==303?"See Other":status==429?"Too Many Requests":"Not Found";
        string headers="HTTP/1.1 "+status+" "+description+"\r\nConnection: close\r\nCache-Control: no-store\r\n"+
            "Content-Type: text/html; charset=utf-8\r\nReferrer-Policy: same-origin\r\nX-Content-Type-Options: nosniff\r\n"+
            "Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'\r\n"+
            (location==null?"":"Location: "+location+"\r\n")+"Content-Length: "+data.Length+"\r\n\r\n";
        byte[] bytes=Encoding.ASCII.GetBytes(headers);
        stream.Write(bytes,0,bytes.Length);
        stream.Write(data,0,data.Length);
    }
}
