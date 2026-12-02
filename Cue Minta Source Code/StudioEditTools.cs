using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

internal sealed partial class StudioShell
{
    static string ProjectDestination(string root, string project, string category)
    {
        if (!Directory.Exists(root)) throw new DirectoryNotFoundException("Choose a project export folder that exists.");
        foreach (string segment in new [] { project, category })
            if (String.IsNullOrWhiteSpace(segment) || segment == "." || segment == ".." ||
                segment.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || segment.EndsWith(".") || segment.EndsWith(" "))
                throw new ArgumentException("Use a valid project and output folder name.");
        return Directory.CreateDirectory(Path.Combine(root,project,category)).FullName;
    }

    async Task<object> DetectPauses(string path,double start,double end,double minimum)
    {
        if (!File.Exists(path)) throw new FileNotFoundException("The recording is missing.");
        if (end <= start || end-start > 1800 || minimum < 1 || minimum > 30)
            throw new ArgumentException("Choose a range up to 30 minutes and a pause length from 1 to 30 seconds.");
        var arguments = "-hide_banner -nostdin -nostats -v info -ss " + Number(start) + " -i " + Quote(path) +
            " -t " + Number(end-start) + " -map 0:a:0 -vn -sn -dn -af silencedetect=noise=-42dB:d=" + Number(minimum) + " -f null NUL";
        using (var process = Process.Start(StartInfo(Tool("ffmpeg"),arguments)))
        {
            var reading = process.StandardError.ReadToEndAsync();
            var exit = Task.Run(() => process.WaitForExit());
            if (await Task.WhenAny(exit,Task.Delay(TimeSpan.FromMinutes(3))) != exit)
            {
                if (!process.HasExited) process.Kill();
                await exit;
                throw new IOException("Pause detection took too long. Try a shorter range.");
            }
            var log = await reading;
            if (process.ExitCode != 0) throw new IOException("Could not read the first audio track for this range.");
            var ranges = new List<object>();
            double pending = -1;
            foreach (Match match in Regex.Matches(log,@"silence_(start|end):\s*(-?[0-9]+(?:\.[0-9]+)?)"))
            {
                double time;
                if (!Double.TryParse(match.Groups[2].Value,NumberStyles.Float,CultureInfo.InvariantCulture,out time)) continue;
                double position = Math.Min(end,Math.Max(start,start+time));
                if (match.Groups[1].Value=="start") pending=position;
                else if (pending>=0)
                {
                    if (position-pending>=minimum-.01) ranges.Add(new { start=pending,end=position });
                    pending=-1;
                }
            }
            if (pending>=0 && end-pending>=minimum) ranges.Add(new { start=pending,end });
            return ranges;
        }
    }
}
