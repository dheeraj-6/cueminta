using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;

internal sealed partial class StudioShell
{
    Process smartAudio;

    sealed class AudioProbe { public AudioStream[] streams { get; set; } }
    sealed class AudioStream
    {
        public string codec_name { get; set; }
        public int channels { get; set; }
        public Dictionary<string,string> tags { get; set; }
    }

    static string ScanFingerprint(string path)
    {
        var file = new FileInfo(path);
        if (!file.Exists) throw new FileNotFoundException("The recording is missing.");
        return file.Length + ":" + file.LastWriteTimeUtc.Ticks;
    }

    async Task<object> InspectScanAudio(string path)
    {
        path = Path.GetFullPath(path);
        string fingerprint = ScanFingerprint(path);
        string response = await Run(Tool("ffprobe"),
            "-v error -select_streams a -show_entries stream=codec_name,channels:stream_tags=title,language -of json " + Quote(path));
        var probe = json.Deserialize<AudioProbe>(response);
        return new { fingerprint, tracks = probe.streams ?? new AudioStream[0] };
    }

    async Task<string> ReadScanAudio(string path, string fingerprint, double start, double seconds, int track)
    {
        if (smartAudio != null) throw new InvalidOperationException("Smart Scan is already reading a recording.");
        if (start < 0 || seconds <= 0 || seconds > 14 || track < 0 || track > 1023 ||
            Double.IsNaN(start) || Double.IsNaN(seconds) || Double.IsInfinity(start))
            throw new ArgumentException("Choose a valid recording range and audio track.");

        path = Path.GetFullPath(path);
        if (ScanFingerprint(path) != fingerprint) throw new IOException("The recording changed. Reopen it before scanning.");
        string arguments = "-nostdin -v error -threads 1 -ss " + Number(start) + " -i " + Quote(path) +
            " -map 0:a:" + track + " -t " + Number(seconds) +
            " -vn -sn -dn -af aresample=16000:async=1:first_pts=0 -ac 1 -c:a pcm_s16le -f s16le pipe:1";
        using (var process = Process.Start(StartInfo(Tool("ffmpeg"), arguments)))
        using (var bytes = new MemoryStream((int)Math.Ceiling(seconds * 32000)))
        {
            smartAudio = process;
            try
            {
                var errors = process.StandardError.ReadToEndAsync();
                await process.StandardOutput.BaseStream.CopyToAsync(bytes);
                await Task.Run(() => process.WaitForExit());
                string details = await errors;
                if (process.ExitCode != 0) throw new IOException("Could not read this audio track. " + details.Trim());
                if (ScanFingerprint(path) != fingerprint) throw new IOException("The recording changed. Reopen it before scanning.");
                return Convert.ToBase64String(bytes.GetBuffer(), 0, (int)bytes.Length);
            }
            finally { smartAudio = null; }
        }
    }

    void CancelScanAudio()
    {
        try { if (smartAudio != null && !smartAudio.HasExited) smartAudio.Kill(); }
        catch (InvalidOperationException) {}
        catch (System.ComponentModel.Win32Exception) {}
    }
}
