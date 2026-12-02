using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;

internal static class NativeRenderChecks
{
    static string ffmpeg, ffprobe, directory, source;

    static int Main(string[] args)
    {
        ffmpeg = args[0]; ffprobe = args[1]; directory = args[2];
        Directory.CreateDirectory(directory);
        source = Path.Combine(directory,"source \u0c24\u0c46\u0c32\u0c41\u0c17\u0c41 & space.mp4");
        RunTool(ffmpeg,"-hide_banner","-v","error","-nostdin","-f","lavfi","-i","testsrc2=size=640x360:rate=24",
            "-f","lavfi","-i","sine=frequency=600","-f","lavfi","-i","sine=frequency=400",
            "-t","7","-map","0:v","-map","1:a","-map","2:a","-g","24","-c:v","libx264","-threads:v","2","-c:a","aac",source);
        var silent = Path.Combine(directory,"silent.mp4");
        RunTool(ffmpeg,"-v","error","-i",source,"-map","0:v","-c","copy",silent);
        foreach (string layout in new[] { "top","bottom","floating","split","game","original","side","reaction","dual","blur","custom" })
        {
            var request = Request(layout);
            request["framing"] = layout=="custom" ? "fill" : "fit";
            request["rotation"] = layout=="custom" ? 90 : 0;
            request["mirror"] = layout=="custom";
            Check(layout,request,"Cpu");
        }
        var direct = Request("original");
        direct["mode"] = "instant";
        direct["start"] = 2.3;
        var instant = Check("instant",direct,"Instant Cut");
        if (!instant.ActualStart.HasValue || Math.Abs(instant.ActualStart.Value-2) > .01)
            throw new Exception("Incorrect keyframe timestamp.");
        direct["mode"] = "audio";
        Check("audio",direct,"Audio only");
        var sequence = Request("game");
        var part = Request("custom");
        var second = Request("original");
        part["template"] = new Dictionary<string,object> { { "game",new[]{0,0,10000,10000} },{ "face",new[]{6000,6000,4000,4000} } };
        second["path"] = silent;
        sequence["sequence"] = new[] { part,second };
        Check("montage",sequence,"Cpu");
        var automatic = Request("original");
        automatic["encoder"] = "Automatic";
        Check("automatic",automatic,null);
        var bad = Request("top");
        bad["face"] = "0,0,641,360";
        ExpectFailure<ArgumentException>("invalid-crop",bad,CancellationToken.None);
        using (var cancel = new CancellationTokenSource())
        {
            cancel.Cancel();
            ExpectFailure<OperationCanceledException>("cancel",Request("original"),cancel.Token);
        }
        Console.WriteLine("Native renderer checks passed.");
        return 0;
    }

    static void ExpectFailure<T>(string label, Dictionary<string,object> request, CancellationToken token) where T : Exception
    {
        var renderer = new StudioRender(ffmpeg,ffprobe,null,token,null,null);
        var output = Path.Combine(directory,label+".mp4");
        try
        {
            renderer.Export(request,output,output+".tmp.mp4",output+".filter");
        }
        catch (T)
        {
            if (File.Exists(output) || File.Exists(output+".tmp.mp4")) throw new Exception("Failed job produced an output.");
            Console.WriteLine(label + " passed");
            return;
        }
        throw new Exception("Expected " + typeof(T).Name);
    }

    static StudioRender.Result Check(string label, Dictionary<string,object> request,string encoder)
    {
        int reports = 0;
        var renderer = new StudioRender(ffmpeg,ffprobe,Path.Combine(directory,"encoder-cache"),CancellationToken.None,
            n => { if (n < 0 || n > 1) throw new Exception("Invalid progress."); Interlocked.Increment(ref reports); },null);
        var output = Path.Combine(directory,label+(label=="audio" ? ".m4a" : ".mp4"));
        var filter = output+".filter";
        var result = renderer.Export(request,output,output+".tmp"+Path.GetExtension(output),filter);
        File.Delete(filter);
        if (!File.Exists(output) || reports==0 || (encoder != null && result.Encoder != encoder))
            throw new Exception("Invalid export: " + label);
        Console.WriteLine(label+" passed ("+result.Encoder+")");
        return result;
    }

    static Dictionary<string,object> Request(string layout)
    {
        return new Dictionary<string,object> {
            { "path", source }, { "start", 1 }, { "duration", 1.25 }, { "width", 180 }, { "height", 320 },
            { "layout", layout }, { "encoder","Cpu" }, { "face","0,0,192,110" }, { "face2","420,0,210,110" },
            { "game","0,0,640,360" }, { "templateGame","0,0,10000,10000" }, { "templateFace","6000,6000,3000,3000" }
        };
    }

    static void RunTool(string tool, params string[] args)
    {
        using (var process = Process.Start(new ProcessStartInfo(tool,String.Join(" ",args.Select(StudioRender.Quote))) { UseShellExecute=false }))
        {
            if (!process.WaitForExit(30000)) { process.Kill(); throw new Exception("Media fixture timed out."); }
            if (process.ExitCode!=0) throw new Exception("Could not create media fixture.");
        }
    }
}
