using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal sealed class ObsConnection : IDisposable
{
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly string settings;
    readonly Action<object> update;
    CancellationTokenSource stop;

    internal ObsConnection(string directory, Action<object> update)
    {
        settings = Path.Combine(directory, "obs-connection.dat");
        this.update = update;
    }

    internal void Restore()
    {
        try
        {
            if (!File.Exists(settings)) return;
            var raw = ProtectedData.Unprotect(File.ReadAllBytes(settings), null, DataProtectionScope.CurrentUser);
            var config = json.Deserialize<Config>(Encoding.UTF8.GetString(raw));
            if (config != null && config.Port > 0 && config.Port <= 65535) Start(config);
        }
        catch (Exception) { update(new { type = "obs", connected = false, message = "Could not read the saved OBS connection." }); }
    }

    internal void Connect(int port, string password, bool remember)
    {
        if (port < 1 || port > 65535) throw new ArgumentException("Enter a valid OBS WebSocket port.");
        var config = new Config { Port = port, Password = password };
        if (remember)
        {
            var raw = Encoding.UTF8.GetBytes(json.Serialize(config));
            File.WriteAllBytes(settings, ProtectedData.Protect(raw, null, DataProtectionScope.CurrentUser));
        }
        else if (File.Exists(settings)) File.Delete(settings);
        Start(config);
    }

    internal void Disconnect()
    {
        Dispose();
        if (File.Exists(settings)) File.Delete(settings);
        update(new { type = "obs", connected = false, message = "OBS is disconnected." });
    }

    public void Dispose()
    {
        if (stop != null) { stop.Cancel(); stop.Dispose(); stop = null; }
    }

    async void Start(Config config)
    {
        Dispose();
        stop = new CancellationTokenSource();
        CancellationToken token = stop.Token;
        string endpoint = "ws://127.0.0.1:" + config.Port.ToString(CultureInfo.InvariantCulture);
        update(new { type = "obs", connected = false, message = "Connecting to OBS…", port = config.Port });
        string recordingSession = "";
        while (!token.IsCancellationRequested)
        {
            try
            {
                using (var ws = new ClientWebSocket())
                {
                    using (var deadline = Timeout(token))
                    {
                        await ws.ConnectAsync(new Uri(endpoint), deadline.Token);
                        var hello = await Read(ws, deadline.Token);
                        if (Integer(hello,"op") != 0) throw new InvalidDataException("OBS did not send a WebSocket v5 handshake.");
                        var data = Object(hello,"d");
                        var auth = Object(data,"authentication");
                        var identify = new Dictionary<string,object> { { "rpcVersion",1 }, { "eventSubscriptions",64 } };
                        if (auth != null)
                            identify["authentication"] = Sha(Sha((config.Password ?? "") + Value(auth,"salt")) + Value(auth,"challenge"));
                        await Send(ws, new { op = 1, d = identify }, deadline.Token);
                        var reply = await Read(ws, deadline.Token);
                        if (Integer(reply,"op") != 2) throw new UnauthorizedAccessException("OBS could not authenticate. Check the WebSocket password.");
                    }
                    string session = "";
                    int inactiveSamples = 0;
                    Action<Dictionary<string,object>> outputEvent = delegate(Dictionary<string,object> content)
                    {
                        if (token.IsCancellationRequested || Value(content,"eventType") != "RecordStateChanged") return;
                        var details = Object(content,"eventData");
                        string state = Value(details,"outputState"), path = Value(details,"outputPath");
                        if ((state == "OBS_WEBSOCKET_OUTPUT_STARTED" || state == "OBS_WEBSOCKET_OUTPUT_RESUMED") && recordingSession == "")
                        {
                            recordingSession = Guid.NewGuid().ToString("N");
                            update(new { type = "obsRecording", session = recordingSession, state = "Recording" });
                        }
                        if (state == "OBS_WEBSOCKET_OUTPUT_STOPPED" && recordingSession != "")
                        {
                            update(new { type = "obsRecording", session = recordingSession, state = "Completed", path });
                            recordingSession = "";
                        }
                    };
                    while (!token.IsCancellationRequested && ws.State == WebSocketState.Open)
                    {
                        Dictionary<string,object> record, stream;
                        using (var deadline = Timeout(token))
                        {
                            record = await Request(ws,"GetRecordStatus",outputEvent,deadline.Token);
                            stream = await Request(ws,"GetStreamStatus",outputEvent,deadline.Token);
                        }
                        bool recording = IsTrue(record,"outputActive"), streaming = IsTrue(stream,"outputActive"), paused = IsTrue(record,"outputPaused");
                        double seconds = Integer(recording ? record : stream,"outputDuration") / 1000.0;
                        if (recording && recordingSession == "")
                        {
                            recordingSession = Guid.NewGuid().ToString("N");
                            update(new { type = "obsRecording", session = recordingSession, state = "Recording" });
                        }
                        if(recording)inactiveSamples=0;
                        else if(recordingSession!="" && ++inactiveSamples>=2)
                        {
                            update(new {type="obsRecording",session=recordingSession,state="Needs recording file"});
                            recordingSession="";
                        }
                        if (!recording && !streaming) session = "";
                        else if (session == "") session = Guid.NewGuid().ToString("N");
                        if (token.IsCancellationRequested) return;
                        update(new { type = "obs", connected = true, recording, streaming, paused, seconds, session = recording ? recordingSession : session, port = config.Port,
                            message = recording && paused ? "OBS recording paused." : recording && streaming ? "OBS is streaming and recording." : recording ? "OBS is recording." :
                                streaming ? "OBS is streaming." : "Connected to OBS." });
                        await Task.Delay(recording || streaming ? 1250 : 2500, token);
                    }
                }
            }
            catch (UnauthorizedAccessException ex)
            {
                if (!token.IsCancellationRequested) update(new { type = "obs", connected = false, message = ex.Message, port = config.Port });
                return;
            }
            catch (Exception)
            {
                if (token.IsCancellationRequested) return;
                update(new { type = "obs", connected = false, message = "Waiting for OBS WebSocket on port " + config.Port + ".", port = config.Port });
            }
            try { await Task.Delay(4500, token); } catch (OperationCanceledException) { return; }
        }
    }

    static CancellationTokenSource Timeout(CancellationToken token)
    {
        var source = CancellationTokenSource.CreateLinkedTokenSource(token);
        source.CancelAfter(4500);
        return source;
    }

    static string Sha(string value)
    {
        using (var sha = SHA256.Create()) return Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(value)));
    }

    async Task<Dictionary<string,object>> Request(ClientWebSocket ws, string name, Action<Dictionary<string,object>> outputEvent, CancellationToken token)
    {
        string requestId = Guid.NewGuid().ToString("N");
        await Send(ws,new { op = 6, d = new { requestType = name, requestId } }, token);
        while (true)
        {
            var response = await Read(ws,token);
            var content = Object(response,"d");
            if (Integer(response,"op") == 5) outputEvent(content);
            if (Integer(response,"op") == 7 && Value(content,"requestId") == requestId)
                return Object(content,"responseData");
        }
    }

    async Task Send(ClientWebSocket ws, object value, CancellationToken token)
    {
        byte[] buffer = Encoding.UTF8.GetBytes(json.Serialize(value));
        await ws.SendAsync(new ArraySegment<byte>(buffer),WebSocketMessageType.Text,true,token);
    }

    async Task<Dictionary<string,object>> Read(ClientWebSocket ws, CancellationToken token)
    {
        var buffer = new byte[4096];
        using (var data = new MemoryStream())
        {
            WebSocketReceiveResult result;
            do
            {
                result = await ws.ReceiveAsync(new ArraySegment<byte>(buffer),token);
                if (result.MessageType == WebSocketMessageType.Close)
                {
                    if ((int?)result.CloseStatus == 4009) throw new UnauthorizedAccessException("OBS password is incorrect.");
                    throw new IOException("OBS closed the connection.");
                }
                if (data.Length + result.Count > 1024 * 1024) throw new IOException("OBS response was too large.");
                data.Write(buffer,0,result.Count);
            } while (!result.EndOfMessage);
            return json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(data.ToArray()));
        }
    }

    static Dictionary<string,object> Object(Dictionary<string,object> data, string key)
    {
        object value;
        return data != null && data.TryGetValue(key,out value) ? value as Dictionary<string,object> : null;
    }

    static string Value(Dictionary<string,object> data, string key)
    {
        object value;
        return data != null && data.TryGetValue(key,out value) ? Convert.ToString(value,CultureInfo.InvariantCulture) : "";
    }

    static int Integer(Dictionary<string,object> data, string key)
    {
        int result;
        return Int32.TryParse(Value(data,key),out result) ? result : 0;
    }

    static bool IsTrue(Dictionary<string,object> data, string key) { return Value(data,key) == "True"; }
    sealed class Config { public int Port { get; set; } public string Password { get; set; } }
}
