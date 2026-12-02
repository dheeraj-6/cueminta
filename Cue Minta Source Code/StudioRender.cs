using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Win32;

internal sealed class StudioRender
{
    internal sealed class Result
    {
        public string Encoder;
        public double? ActualStart;
    }

    sealed class Media
    {
        public int Width, Height;
        public double? Duration;
        public double Origin;
        public string Codec, Rate;
        public string[] Audio;
    }

    sealed class Clip
    {
        public string Path, Layout, Framing;
        public double Start, Duration;
        public int[] Face, Face2, Game, TemplateGame, TemplateFace;
        public int Rotation, FaceSize, FaceX, FaceY;
        public bool Mirror;
    }

    static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;
    static readonly string[] Encoders = { "Nvidia", "Amd", "Intel", "Cpu" };
    static readonly string[] Layouts = { "top", "bottom", "floating", "split", "game", "original", "side", "reaction", "dual", "blur", "custom" };
    static readonly Regex BlockingError = new Regex("No space left on device|disk (is )?full|Access is denied|Permission denied|No such file or directory|Error opening input|Invalid data found when processing input|Error (while )?decoding|Immediate exit requested|received signal", RegexOptions.IgnoreCase);
    readonly string ffmpeg, ffprobe, cacheDirectory;
    readonly CancellationToken cancellation;
    readonly Action<double> progress;
    readonly Action<string> log;
    readonly JavaScriptSerializer json = new JavaScriptSerializer();

    public StudioRender(string ffmpeg, string ffprobe, string cacheDirectory, CancellationToken cancellation, Action<double> progress, Action<string> log)
    {
        this.ffmpeg = ffmpeg;
        this.ffprobe = ffprobe;
        this.cacheDirectory = cacheDirectory;
        this.cancellation = cancellation;
        this.progress = progress;
        this.log = log;
    }

    public Result Export(Dictionary<string,object> request, string output, string partial, string filterFile)
    {
        string mode = Read(request,"mode","render");
        string encoder = Read(request,"encoder","Automatic");
        if (!new[] { "render", "instant", "audio" }.Contains(mode) ||
            (encoder != "Automatic" && !Encoders.Contains(encoder)))
            throw new ArgumentException("Invalid export settings.");
        string extension = mode == "audio" ? ".m4a" : ".mp4";
        if (!String.Equals(Path.GetExtension(output),extension,StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Output must use the " + extension + " extension.");
        if (File.Exists(output)) throw new IOException("An export with this filename already exists.");
        if (!Directory.Exists(Path.GetDirectoryName(output))) throw new IOException("Choose an existing export folder.");
        var clip = ParseClip(request,false);
        var media = Probe(clip.Path);
        var sequence = Value(request,"sequence") as IList;
        if (sequence == null) ValidateRange(clip,media);
        if (mode != "render")
        {
            if (sequence != null) throw new ArgumentException("Sequences require video export.");
            return Direct(clip,media,mode,output,partial);
        }

        int width = Integer(request,"width",1080,144,4096);
        int height = Integer(request,"height",1920,144,4096);
        if (width % 2 != 0 || height % 2 != 0) throw new ArgumentException("Output dimensions must be even.");
        var args = RenderArguments();
        int threads = ThreadBudget(Integer(request,"threads",0,0,64));
        string graph;
        double duration = clip.Duration;
        if (sequence == null)
        {
            args.AddRange(new[] { "-ss", Time(clip.Start), "-i", clip.Path, "-t", Time(clip.Duration) });
            graph = Graph(clip,media,width,height);
        }
        else
        {
            graph = SequenceGraph(sequence,width,height,media.Rate,args,out duration);
        }
        File.WriteAllText(filterFile,graph,new UTF8Encoding(false));
        args.AddRange(new[] { "-filter_complex_threads",threads.ToString(Invariant),"-/filter_complex",filterFile,"-map","[out]",
            "-map",sequence == null ? "0:a:0?" : "[joinedAudio]","-map_metadata","-1","-map_chapters","-1" });

        string selectedCache = null;
        string selected = encoder;
        if (encoder == "Automatic")
        {
            var fingerprint = EncoderFingerprint();
            selected = null;
            foreach (string candidate in Encoders)
            {
                string key = CacheKey(fingerprint,candidate,width,height,media.Rate);
                bool? works = ReadCache(key);
                if (!works.HasValue)
                {
                    works = TestEncoder(candidate,width,height,media.Rate);
                    WriteCache(key,works.Value);
                }
                if (!works.Value) continue;
                selected = candidate;
                selectedCache = key;
                break;
            }
            if (selected == null) throw new InvalidOperationException("No H.264 encoder passed the test for this output size.");
        }

        var attempts = encoder == "Automatic" && selected != "Cpu" ? new[] { selected,"Cpu" } : new[] { selected };
        foreach (string attempt in attempts)
        {
            var command = new List<string>(args);
            command.AddRange(EncoderOptions(attempt));
            if (attempt == "Cpu") command.AddRange(new[] { "-threads:v",threads.ToString(Invariant) });
            command.AddRange(new[] { "-c:a","aac","-b:a","192k","-movflags","+faststart",partial });
            var result = Run(ffmpeg,command,duration,180);
            if (result.ExitCode == 0)
            {
                try
                {
                    Media rendered = Probe(partial);
                    if (rendered.Codec != "h264" || rendered.Width != width || rendered.Height != height)
                        throw new InvalidOperationException("The file does not match the requested H.264 output.");
                }
                catch (InvalidOperationException error)
                {
                    result.ExitCode = 1;
                    result.Error = error.Message;
                }
                if (result.ExitCode == 0)
                {
                    Commit(partial,output);
                    return new Result { Encoder=attempt };
                }
            }
            if (BlockingError.IsMatch(result.Error) || encoder != "Automatic" || attempt == "Cpu")
                throw new InvalidOperationException("Could not export using " + attempt + ". " + Diagnostic(result.Error) +
                    (encoder != "Automatic" && attempt != "Cpu" ? " Try Automatic or CPU." : ""));
            WriteCache(selectedCache,false);
            File.Delete(partial);
            if (progress != null) progress(0);
        }
        throw new InvalidOperationException("Could not export this clip.");
    }

    Result Direct(Clip clip, Media media, string mode, string output, string partial)
    {
        var args = RenderArguments();
        args.AddRange(new[] { "-ss",Time(clip.Start),"-i",clip.Path,"-t",Time(clip.Duration) });
        double actualStart = clip.Start;
        bool instant = mode == "instant";
        if (instant)
        {
            if (!new[] { "h264","hevc","av1","vp9" }.Contains(media.Codec) ||
                media.Audio.Except(new[] { "aac","mp3","ac3","eac3","alac","opus" }).Any())
                throw new InvalidOperationException("Instant Cut requires MP4-compatible video and audio. Use a regular export for this recording.");
            actualStart = 0;
            if (clip.Start > 0)
            {
                double position = media.Origin + clip.Start;
                var packets = ProbeJson(clip.Path,"-select_streams","V:0","-read_intervals",Time(Math.Max(0,position))+"%+#128",
                    "-show_packets","-show_entries","packet=pts_time,flags");
                var candidates = Objects(packets,"packets").Where(p => Read(p,"flags","").Contains("K"))
                    .Select(p => OptionalNumber(p,"pts_time")).Where(p => p.HasValue && p.Value <= position + .000001).ToArray();
                if (candidates.Length == 0) throw new InvalidOperationException("A preceding keyframe could not be found. Use a regular export.");
                actualStart = Math.Max(0,candidates.Max().Value - media.Origin);
            }
            args.AddRange(new[] { "-map","0:V:0","-map","0:a?","-c","copy","-avoid_negative_ts","make_zero" });
        }
        else
        {
            if (media.Audio.Length == 0) throw new InvalidOperationException("This recording has no audio track.");
            args.AddRange(new[] { "-map","0:a:0","-vn","-c:a","aac","-b:a","192k" });
        }
        args.AddRange(new[] { "-movflags","+faststart",partial });
        var result = Run(ffmpeg,args,clip.Duration,180);
        if (result.ExitCode != 0) throw new InvalidOperationException("Could not export this range. " + Diagnostic(result.Error));
        var streams = Objects(ProbeJson(partial,"-show_entries","stream=codec_type,codec_name"),"streams").ToArray();
        var audio = streams.Where(s => Read(s,"codec_type","") == "audio").Select(s => Read(s,"codec_name","")).ToArray();
        if (instant ? (!streams.Any(s => Read(s,"codec_type","") == "video") || !audio.SequenceEqual(media.Audio))
            : !audio.SequenceEqual(new[] { "aac" }))
            throw new InvalidOperationException("The exported file could not be validated.");
        Commit(partial,output);
        return new Result { Encoder=instant ? "Instant Cut" : "Audio only", ActualStart=actualStart };
    }

    void Commit(string partial, string output)
    {
        cancellation.ThrowIfCancellationRequested();
        File.Move(partial,output);
    }

    string SequenceGraph(IList sequence, int width, int height, string rate, List<string> inputs, out double duration)
    {
        if (sequence.Count < 1 || sequence.Count > 40) throw new ArgumentException("A sequence needs between 1 and 40 segments.");
        var filters = new List<string>();
        var labels = new StringBuilder();
        duration = 0;
        for (int index = 0; index < sequence.Count; index++)
        {
            var values = sequence[index] as Dictionary<string,object>;
            if (values == null) throw new ArgumentException("Invalid sequence segment.");
            var clip = ParseClip(values,true);
            if (clip.Duration < .04) throw new ArgumentException("A sequence segment is too short.");
            var media = Probe(clip.Path);
            ValidateRange(clip,media);
            string length = Time(clip.Duration);
            duration += clip.Duration;
            inputs.AddRange(new[] { "-ss",Time(clip.Start),"-t",length,"-threads","1","-i",clip.Path });
            string i = index.ToString(Invariant);
            filters.Add(Regex.Replace(Graph(clip,media,width,height),@"\[([A-Za-z]+)\]","[s"+i+"_$1]").Replace("[0:V:0]","["+i+":V:0]"));
            filters.Add("[s"+i+"_out]fps="+rate+",setpts=PTS-STARTPTS,setsar=1[v"+i+"]");
            string audio = media.Audio.Length > 0
                ? "["+i+":a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur="+length
                : "anullsrc=r=48000:cl=stereo";
            filters.Add(audio+",atrim=duration="+length+",asetpts=PTS-STARTPTS[a"+i+"]");
            labels.Append("[v").Append(i).Append("][a").Append(i).Append(']');
        }
        filters.Add(labels+"concat=n="+sequence.Count+":v=1:a=1[out][joinedAudio]");
        return String.Join(";",filters);
    }

    static string Graph(Clip clip, Media media, int width, int height)
    {
        int w = width, h = height;
        if (clip.Rotation == 90 || clip.Rotation == 270) { w = height; h = width; }
        Func<int[],int,int,string,string> fit = (region,x,y,name) => RegionFilter(region,media,x,y,clip.Framing,name);
        string face, game, graph;
        switch (clip.Layout)
        {
            case "original":
            case "game":
                var region = clip.Layout == "original" ? new[] { 0,0,media.Width,media.Height } : clip.Game;
                graph = "[0:V:0]"+fit(region,w,h,"Video");
                break;
            case "custom":
                var g = TemplateBox(clip.TemplateGame,w,h);
                game = fit(clip.Game,g[2],g[3],"Gameplay");
                string bg = "crop=2:2,scale="+w+":"+h+",setsar=1,drawbox=c=black:t=fill";
                string overlay = "[bg][game]overlay="+g[0]+":"+g[1]+":shortest=1";
                if (clip.TemplateFace == null)
                {
                    graph = "[0:V:0]split=2[a][b];[a]"+bg+"[bg];[b]"+game+"[game];"+overlay;
                }
                else
                {
                    var f = TemplateBox(clip.TemplateFace,w,h);
                    face = fit(clip.Face,f[2],f[3],"Facecam");
                    graph = "[0:V:0]split=3[a][b][c];[a]"+bg+"[bg];[b]"+game+"[game];[c]"+face+
                        "[face];"+overlay+"[base];[base][face]overlay="+f[0]+":"+f[1]+":shortest=1";
                }
                break;
            case "blur":
                var front = RegionFilter(clip.Game,media,w,h,"inside","Gameplay");
                var back = RegionFilter(clip.Game,media,w,h,"fill","Gameplay");
                graph = "[0:V:0]split=2[a][b];[a]"+back+",gblur=sigma=18[bg];[b]"+front+"[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2:shortest=1";
                break;
            case "dual":
                int left = Even(w*.5), top = Even(h*.35);
                face = fit(clip.Face,left,top,"Facecam");
                var second = fit(clip.Face2,w-left,top,"Second facecam");
                game = fit(clip.Game,w,h-top,"Gameplay");
                graph = "[0:V:0]split=3[a][b][c];[a]"+face+"[first];[b]"+second+"[second];[c]"+game+
                    "[game];[first][second]hstack=inputs=2[top];[top][game]vstack=inputs=2";
                break;
            case "floating":
                int fw = Even(w*clip.FaceSize/100.0), fh = Even(h*clip.FaceSize/160.0), margin = Even(w*.035);
                int x = margin+Even((w-fw-2*margin)*clip.FaceX/100.0), y = margin+Even((h-fh-2*margin)*clip.FaceY/100.0);
                graph = TwoRegions(fit(clip.Face,fw,fh,"Facecam"),fit(clip.Game,w,h,"Gameplay"))+
                    "[game][face]overlay="+x+":"+y+":shortest=1";
                break;
            case "side":
                int gw = Even(w*.6);
                graph = TwoRegions(fit(clip.Face,w-gw,h,"Facecam"),fit(clip.Game,gw,h,"Gameplay"))+"[game][face]hstack=inputs=2";
                break;
            default:
                double share = clip.Layout == "split" ? .5 : clip.Layout == "reaction" ? .7 : .25;
                int faceHeight = Even(h*share);
                graph = TwoRegions(fit(clip.Face,w,faceHeight,"Facecam"),fit(clip.Game,w,h-faceHeight,"Gameplay"))+
                    (clip.Layout == "bottom" ? "[game][face]" : "[face][game]")+"vstack=inputs=2";
                break;
        }
        switch (clip.Rotation)
        {
            case 90: graph += ",transpose=clock"; break;
            case 180: graph += ",hflip,vflip"; break;
            case 270: graph += ",transpose=cclock"; break;
        }
        return graph + (clip.Mirror ? ",hflip" : "") + ",format=yuv420p[out]";
    }

    static string TwoRegions(string face, string game)
    {
        return "[0:V:0]split=2[a][b];[a]"+face+"[face];[b]"+game+"[game];";
    }

    static string RegionFilter(int[] region, Media media, int w, int h, string sizing, string name)
    {
        if (region == null || region[2] < 2 || region[3] < 2 ||
            (long)region[0]+region[2] > media.Width || (long)region[1]+region[3] > media.Height)
            throw new ArgumentException(name + " must fit within the source video frame.");
        string target = w+":"+h;
        string filter = "crop=w="+region[2]+":h="+region[3]+":x="+region[0]+":y="+region[1]+":exact=1,scale="+target+
            ":force_original_aspect_ratio="+(sizing=="fill" ? "increase" : "decrease")+":force_divisible_by=2:reset_sar=1";
        if (sizing == "fill") filter += ",crop="+target;
        if (sizing == "fit") filter += ",pad="+target+":(ow-iw)/2:(oh-ih)/2";
        return filter+",setsar=1";
    }

    static int[] TemplateBox(int[] box, int width, int height)
    {
        if (box == null || box[2] < 1 || box[3] < 1 || (long)box[0]+box[2] > 10000 || (long)box[1]+box[3] > 10000)
            throw new ArgumentException("The template box must fit the output canvas.");
        int x = Math.Min(width-2,Even(width*box[0]/10000.0));
        int y = Math.Min(height-2,Even(height*box[1]/10000.0));
        return new[] { x,y,Math.Max(2,Math.Min(width-x,Even(width*box[2]/10000.0))),
            Math.Max(2,Math.Min(height-y,Even(height*box[3]/10000.0))) };
    }

    static int Even(double value) { return (int)(2 * Math.Floor(value / 2)); }

    Media Probe(string path)
    {
        var data = ProbeJson(path,"-show_streams","-show_format");
        var streams = Objects(data,"streams").ToArray();
        var video = streams.FirstOrDefault(s => Read(s,"codec_type","") == "video" &&
            Read(Value(s,"disposition") as Dictionary<string,object>,"attached_pic","0") != "1");
        if (video == null) throw new InvalidOperationException("The recording contains no video stream.");
        var format = Value(data,"format") as Dictionary<string,object>;
        int w = Integer(video,"width",0,1,Int32.MaxValue), h = Integer(video,"height",0,1,Int32.MaxValue);
        if (w < 1 || h < 1) throw new InvalidOperationException("Could not determine the video dimensions.");
        if (Objects(video,"side_data_list").Any(s => Math.Abs(OptionalNumber(s,"rotation").GetValueOrDefault()%180)==90))
        { int swap=w; w=h; h=swap; }
        return new Media {
            Width=w, Height=h, Duration=OptionalNumber(format,"duration"), Origin=OptionalNumber(format,"start_time").GetValueOrDefault(),
            Codec=Read(video,"codec_name",""), Rate=FrameRate(video),
            Audio=streams.Where(s => Read(s,"codec_type","")=="audio").Select(s => Read(s,"codec_name","")).ToArray()
        };
    }

    Dictionary<string,object> ProbeJson(string path, params string[] options)
    {
        var args = new List<string> { "-v","error" };
        args.AddRange(options);
        args.AddRange(new[] { "-of","json",path });
        var result = Run(ffprobe,args,0,45);
        if (result.ExitCode != 0) throw new InvalidOperationException("FFprobe could not read the video. "+Diagnostic(result.Error));
        return json.Deserialize<Dictionary<string,object>>(result.Output);
    }

    static string FrameRate(Dictionary<string,object> video)
    {
        foreach (string key in new[] { "avg_frame_rate","r_frame_rate" })
        {
            string rate = Read(video,key,"");
            if (!Regex.IsMatch(rate,@"^[1-9]\d{0,8}/[1-9]\d{0,8}$")) continue;
            var parts = rate.Split('/');
            int numerator = Int32.Parse(parts[0],Invariant), denominator = Int32.Parse(parts[1],Invariant);
            double fps = (double)numerator / denominator;
            if (fps < 1 || fps > 240) continue;
            int a = numerator, b = denominator;
            while (b != 0) { int remainder = a % b; a=b; b=remainder; }
            return (numerator/a)+"/"+(denominator/a);
        }
        return "30/1";
    }

    static Clip ParseClip(Dictionary<string,object> value, bool segment)
    {
        string path = Read(value,"path","");
        if (String.IsNullOrWhiteSpace(path)) throw new ArgumentException("Select a source recording.");
        path = Path.GetFullPath(path);
        if (!File.Exists(path)) throw new FileNotFoundException("This source recording is missing. Relink it and retry.");
        string layout = Read(value,"layout","top"), framing = Read(value,"framing","fit");
        int rotation = Integer(value,"rotation",0,0,270);
        if (!Layouts.Contains(layout) || (framing != "fit" && framing != "fill") || rotation % 90 != 0)
            throw new ArgumentException("Invalid layout or framing settings.");
        var template = Value(value,"template") as Dictionary<string,object>;
        return new Clip {
            Path=path, Layout=layout, Framing=framing, Rotation=rotation,
            Start=Number(value,"start",0,Int32.MaxValue), Duration=Number(value,"duration",.001,Int32.MaxValue),
            Face=Box(Value(value,"face")), Face2=Box(Value(value,"face2")) ?? new[] { 0,0,2,2 }, Game=Box(Value(value,"game")),
            TemplateGame=Box(segment ? Value(template,"game") : Value(value,"templateGame")),
            TemplateFace=Box(segment ? Value(template,"face") : Value(value,"templateFace")),
            FaceSize=Integer(value,"faceSize",32,20,65), FaceX=Integer(value,"faceX",100,0,100), FaceY=Integer(value,"faceY",100,0,100),
            Mirror=Object.Equals(Value(value,"mirror"),true)
        };
    }

    static void ValidateRange(Clip clip, Media media)
    {
        if (media.Duration.HasValue && clip.Start+clip.Duration > media.Duration.Value+.001)
            throw new ArgumentException("The requested clip range exceeds the recording duration.");
    }

    static object Value(Dictionary<string,object> data, string key)
    {
        object value;
        return data != null && data.TryGetValue(key,out value) ? value : null;
    }

    static string Read(Dictionary<string,object> data, string key, string fallback)
    {
        string text = Convert.ToString(Value(data,key),Invariant);
        return String.IsNullOrEmpty(text) ? fallback : text;
    }

    static IEnumerable<Dictionary<string,object>> Objects(Dictionary<string,object> data, string key)
    {
        var values = Value(data,key) as IList;
        return values == null ? Enumerable.Empty<Dictionary<string,object>>() : values.OfType<Dictionary<string,object>>();
    }

    static double? OptionalNumber(Dictionary<string,object> data, string key)
    {
        double result;
        return Double.TryParse(Read(data,key,""),NumberStyles.Float,Invariant,out result) &&
            !Double.IsNaN(result) && !Double.IsInfinity(result) ? (double?)result : null;
    }

    static double Number(Dictionary<string,object> data, string key, double min, double max)
    {
        double? value = OptionalNumber(data,key);
        if (!value.HasValue || value.Value < min || value.Value > max) throw new ArgumentException("Invalid "+key+" value.");
        return value.Value;
    }

    static int Integer(Dictionary<string,object> data, string key, int fallback, int min, int max)
    {
        if (Read(data,key,"") == "") return fallback;
        double value = Number(data,key,min,max);
        if (value != Math.Truncate(value)) throw new ArgumentException("Invalid "+key+" value.");
        return (int)value;
    }

    static int[] Box(object value)
    {
        if (value == null || Object.Equals(value,"")) return null;
        var list = value as IList;
        var parts = list == null ? Convert.ToString(value,Invariant).Split(',') : list.Cast<object>().Select(p => Convert.ToString(p,Invariant)).ToArray();
        if (parts.Length != 4 || parts.Any(p => !Regex.IsMatch(p,@"^[0-9]{1,7}$")))
            throw new ArgumentException("Select valid video regions before exporting.");
        return parts.Select(p => Int32.Parse(p,Invariant)).ToArray();
    }

    static string Time(double seconds) { return seconds.ToString("0.#########",Invariant); }

    static List<string> RenderArguments()
    {
        return new List<string> { "-progress","pipe:1","-nostats","-hide_banner","-nostdin","-n" };
    }

    static int ThreadBudget(int requested)
    {
        int budget = requested > 0 ? requested : Math.Max(1,Math.Min(4,Environment.ProcessorCount/2));
        if (requested == 0)
        {
            try
            {
                var memory = new Microsoft.VisualBasic.Devices.ComputerInfo();
                if (memory.TotalPhysicalMemory <= 6UL*1024*1024*1024 || memory.AvailablePhysicalMemory <= 2UL*1024*1024*1024)
                    budget = Math.Min(budget,2);
            }
            catch (InvalidOperationException) { budget = Math.Min(budget,2); }
        }
        foreach (string name in new[] { "obs64","obs32" })
        {
            var processes = Process.GetProcessesByName(name);
            foreach (var process in processes) process.Dispose();
            if (processes.Length != 0) return Math.Min(budget,2);
        }
        return budget;
    }

    static string[] EncoderOptions(string encoder)
    {
        switch (encoder)
        {
            case "Nvidia": return new[] { "-c:v","h264_nvenc","-preset","p5","-rc","vbr","-cq","21","-b:v","0" };
            case "Amd": return new[] { "-c:v","h264_amf","-b:v","8M" };
            case "Intel": return new[] { "-c:v","h264_qsv","-pix_fmt","nv12","-b:v","8M" };
            default: return new[] { "-c:v","libx264","-preset","fast","-crf","20" };
        }
    }

    bool TestEncoder(string name, int width, int height, string rate)
    {
        var args = new List<string> { "-hide_banner","-loglevel","error","-nostdin","-f","lavfi","-i",
            "color=size="+width+"x"+height+":rate="+rate+",format=yuv420p" };
        args.AddRange(EncoderOptions(name));
        if (name == "Cpu") args.AddRange(new[] { "-threads:v","2" });
        args.AddRange(new[] { "-frames:v","6","-f","null","NUL" });
        try { return Run(ffmpeg,args,0,6).ExitCode == 0; }
        catch (TimeoutException) { return false; }
    }

    string EncoderFingerprint()
    {
        var tool = new FileInfo(ffmpeg);
        try
        {
            using (var adapters = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}"))
            {
                if (adapters == null) return null;
                var values = new List<string>();
                foreach (string name in adapters.GetSubKeyNames().OrderBy(s => s,StringComparer.Ordinal))
                    using (var key = adapters.OpenSubKey(name))
                    {
                        if (key == null || key.GetValue("DriverVersion") == null) continue;
                        values.Add(String.Join(":",new[] { "MatchingDeviceId","DriverVersion","DriverDate","InfPath" }.Select(k => Convert.ToString(key.GetValue(k),Invariant))));
                    }
                return values.Count == 0 ? null : String.Join("|",new[] { "studio-render-v1",tool.FullName,tool.Length.ToString(Invariant),
                    tool.LastWriteTimeUtc.Ticks.ToString(Invariant),String.Join("|",values) });
            }
        }
        catch (UnauthorizedAccessException) { return null; }
        catch (System.Security.SecurityException) { return null; }
        catch (IOException) { return null; }
    }

    string CacheKey(string fingerprint, string encoder, int width, int height, string rate)
    {
        if (String.IsNullOrEmpty(cacheDirectory) || fingerprint == null) return null;
        using (var hash = SHA256.Create())
        {
            string key = fingerprint+"|"+encoder+"|"+width+"|"+height+"|"+rate;
            return Path.Combine(cacheDirectory,BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(key))).Replace("-","")+".txt");
        }
    }

    static bool? ReadCache(string path)
    {
        if (path == null) return null;
        try
        {
            var age = DateTime.UtcNow-File.GetLastWriteTimeUtc(path);
            if (age < TimeSpan.Zero || age.TotalDays >= 7) return null;
            bool works;
            if (Boolean.TryParse(File.ReadAllText(path),out works) && (works || age.TotalMinutes < 5)) return works;
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return null;
    }

    static void WriteCache(string path, bool works)
    {
        if (path == null) return;
        string temp = path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(temp,works.ToString());
            if (File.Exists(path)) File.Replace(temp,path,null);
            else File.Move(temp,path);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        finally
        {
            try { File.Delete(temp); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    sealed class ProcessResult
    {
        public int ExitCode;
        public string Output, Error;
    }

    ProcessResult Run(string executable, IEnumerable<string> arguments, double duration, int timeoutSeconds)
    {
        cancellation.ThrowIfCancellationRequested();
        var output = new StringBuilder();
        var errors = new StringBuilder();
        long lastPosition = -1;
        long lastActivity = Stopwatch.GetTimestamp();
        using (var process = new Process { StartInfo = new ProcessStartInfo(executable,String.Join(" ",arguments.Select(Quote))) {
            UseShellExecute=false, CreateNoWindow=true, RedirectStandardOutput=true, RedirectStandardError=true,
            StandardOutputEncoding=Encoding.UTF8, StandardErrorEncoding=Encoding.UTF8 } })
        {
            process.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) {
                if (e.Data == null) return;
                if (duration == 0) { output.AppendLine(e.Data); return; }
                long position;
                if (e.Data.StartsWith("out_time_us=",StringComparison.Ordinal) && Int64.TryParse(e.Data.Substring(12),out position) &&
                    position > lastPosition)
                {
                    lastPosition = position;
                    Interlocked.Exchange(ref lastActivity,Stopwatch.GetTimestamp());
                    if (progress != null) progress(Math.Max(0,Math.Min(.99,position/(duration*1000000))));
                }
            };
            process.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e) {
                if (e.Data == null) return;
                errors.AppendLine(e.Data);
                if (errors.Length > 65536) errors.Remove(0,errors.Length-65536);
            };
            process.Start();
            try
            {
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();
                while (!process.WaitForExit(200))
                {
                    cancellation.ThrowIfCancellationRequested();
                    if ((Stopwatch.GetTimestamp()-Interlocked.Read(ref lastActivity))/(double)Stopwatch.Frequency >= timeoutSeconds)
                        throw new TimeoutException(duration > 0 ? "Export stalled and was stopped. Retry the job." : "A media tool stopped responding.");
                }
                process.WaitForExit();
                cancellation.ThrowIfCancellationRequested();
                string error = errors.ToString();
                if (log != null && (duration > 0 || process.ExitCode != 0)) log(error);
                return new ProcessResult { ExitCode=process.ExitCode, Output=output.ToString(), Error=error };
            }
            finally
            {
                if (!process.HasExited)
                {
                    try { process.Kill(); }
                    catch (InvalidOperationException) { }
                    process.WaitForExit();
                }
            }
        }
    }

    static string Diagnostic(string error)
    {
        var lines = error.Split(new[] { '\r','\n' },StringSplitOptions.RemoveEmptyEntries);
        return String.Join(" ",lines.Where(l => BlockingError.IsMatch(l)).Concat(lines.Skip(Math.Max(0,lines.Length-3))).Distinct());
    }

    // Match the Windows C-runtime argument parser, including trailing backslashes.
    internal static string Quote(string value)
    {
        var argument = new StringBuilder("\"");
        int slashes = 0;
        foreach (char ch in value)
        {
            if (ch == '\\') { slashes++; continue; }
            argument.Append('\\',ch == '"' ? slashes*2+1 : slashes).Append(ch);
            slashes = 0;
        }
        return argument.Append('\\',slashes*2).Append('"').ToString();
    }
}
