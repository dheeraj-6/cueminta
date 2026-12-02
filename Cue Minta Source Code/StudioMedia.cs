using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

internal sealed partial class StudioShell
{
    const string LocalMediaOrigin = "https://media.cueminta.test/";
    readonly Dictionary<string,string> mediaIds = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
    readonly Dictionary<string,string> mediaPaths = new Dictionary<string,string>(StringComparer.Ordinal);
    static readonly Regex ByteRange = new Regex(@"\Abytes=(\d*)-(\d*)\z", RegexOptions.CultureInvariant);

    // Versioned Gyan Essentials Build from the provider's official GitHub mirror.
    const string FFmpegBuild = "ffmpeg-9.1-essentials_build";
    const long FFmpegArchiveSize = 119467219;
    const string FFmpegArchiveSha256 = "b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd";
    static readonly Uri FFmpegArchive = new Uri("https://github.com/GyanD/codexffmpeg/releases/download/9.1/" + FFmpegBuild + ".zip");
    string ManagedFFmpegDirectory { get { return Path.Combine(Data, "FFmpeg", FFmpegBuild); } }
    bool installingMediaTools;

    void EnsureMediaToolsIdle()
    {
        if (installingMediaTools) throw new InvalidOperationException("FFmpeg setup is already running.");
    }

    async Task InstallMediaTools()
    {
        EnsureMediaToolsIdle();
        installingMediaTools = true;
        try
        {
            string installed = ManagedFFmpegDirectory;
            var showProgress = new Progress<string>(message => Push(new { type = "mediaToolsProgress", message }));
            var progress = (IProgress<string>)showProgress;
            if (HasMediaTools(Path.Combine(installed, "bin")))
            {
                MediaTools existing = null;
                try { existing = await CheckMediaTools(Path.Combine(installed, "bin")); }
                catch (InvalidOperationException) { }
                catch (IOException) { }
                catch (System.ComponentModel.Win32Exception) { }
                if (existing != null)
                {
                    SaveVerifiedMediaTools(existing);
                    return;
                }
            }

            string parent = Path.GetDirectoryName(installed);
            string session = Guid.NewGuid().ToString("N");
            string pending = Path.Combine(parent, "setup-" + session);
            string archive = Path.Combine(pending, "build.zip");
            string extracted = Path.Combine(pending, "tools");
            Directory.CreateDirectory(pending);
            try
            {
                progress.Report("Downloading FFmpeg (114 MiB)...");
                await StudioUpdates.DownloadVerifiedZip(FFmpegArchive, archive, FFmpegArchiveSize, FFmpegArchiveSha256,
                    percent => progress.Report("Downloading FFmpeg... " + percent + "%"));
                progress.Report("Extracting verified FFmpeg tools...");
                await Task.Run(() => ExtractManagedFFmpeg(archive, extracted));
                progress.Report("Checking FFmpeg compatibility...");
                var result = await CheckMediaTools(Path.Combine(extracted, "bin"));
                if (Directory.Exists(installed)) installed += "-" + session;
                Directory.Move(extracted, installed);
                result.Directory = Path.Combine(installed, "bin");
                SaveVerifiedMediaTools(result);
            }
            catch (System.Net.WebException ex)
            {
                throw new IOException("Could not download FFmpeg. Check your connection and try again.", ex);
            }
            catch (System.ComponentModel.Win32Exception ex)
            {
                throw new IOException("Windows could not start the downloaded FFmpeg tools. Check Windows Security for details or choose an existing compatible folder.", ex);
            }
            finally
            {
                try { Directory.Delete(pending, true); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
        finally { installingMediaTools = false; }
    }

    internal static void ExtractManagedFFmpeg(string path, string target)
    {
        using (var input = File.OpenRead(path))
        using (var zip = new ZipArchive(input, ZipArchiveMode.Read))
        {
            Directory.CreateDirectory(Path.Combine(target, "bin"));
            foreach (string relative in new[] { "bin/ffmpeg.exe", "bin/ffprobe.exe", "LICENSE" })
            {
                var entry = zip.GetEntry(FFmpegBuild + "/" + relative);
                if (entry == null || entry.Length <= 0 || entry.Length > 256 * 1024 * 1024)
                    throw new IOException("The FFmpeg archive is missing an expected file.");
                string destination = Path.Combine(target, relative);
                using (var compressed = entry.Open())
                using (var output = new FileStream(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    compressed.CopyTo(output);
                if (relative.EndsWith(".exe", StringComparison.Ordinal))
                    StudioUpdates.MarkInternetOrigin(destination);
            }
        }
    }

    string MediaUrl(string path)
    {
        string id;
        if (!mediaIds.TryGetValue(path,out id))
        {
            id = Guid.NewGuid().ToString("N");
            mediaIds.Add(path,id);
            mediaPaths.Add(id,path);
        }
        return LocalMediaOrigin + id;
    }

    sealed class MediaResponse
    {
        public int Status;
        public string Reason, Headers;
        public Stream Content;
    }

    static MediaResponse MediaError(int status,string reason,string headers = "")
    {
        return new MediaResponse { Status = status, Reason = reason, Headers = "Cache-Control: no-store\r\n" + headers };
    }

    async void ServeLocalMedia(object sender, CoreWebView2WebResourceRequestedEventArgs args)
    {
        var core = (CoreWebView2)sender;
        var uri = new Uri(args.Request.Uri);
        string path;
        if (uri.Query != "" || !mediaPaths.TryGetValue(uri.AbsolutePath.TrimStart('/'),out path))
        {
            args.Response = core.Environment.CreateWebResourceResponse(null,404,"Not Found","Cache-Control: no-store");
            return;
        }
        string method = args.Request.Method;
        if (method != "GET" && method != "HEAD")
        {
            args.Response = core.Environment.CreateWebResourceResponse(null,405,"Method Not Allowed","Allow: GET, HEAD");
            return;
        }
        string range = args.Request.Headers.Contains("Range") ? args.Request.Headers.GetHeader("Range") : "";
        using (var deferral = args.GetDeferral())
        {
            MediaResponse result = await Task.Run(() => OpenLocalMedia(path,range,method=="HEAD"));
            if (!IsDisposed && !Disposing)
            {
                try { args.Response = core.Environment.CreateWebResourceResponse(result.Content,result.Status,result.Reason,result.Headers); }
                catch (InvalidOperationException) { if (result.Content != null) result.Content.Dispose(); }
                catch (System.Runtime.InteropServices.COMException) { if (result.Content != null) result.Content.Dispose(); }
            }
            else if (result.Content != null) result.Content.Dispose();
        }
    }

    sealed class MediaRangeStream : Stream
    {
        readonly FileStream file;
        readonly long first, length;

        internal MediaRangeStream(FileStream file,long first,long length)
        {
            this.file = file;
            this.first = first;
            this.length = length;
            file.Position = first;
        }

        public override bool CanRead { get { return true; } }
        public override bool CanSeek { get { return true; } }
        public override bool CanWrite { get { return false; } }
        public override long Length { get { return length; } }
        public override long Position
        {
            get { return file.Position-first; }
            set
            {
                if (value < 0 || value > length) throw new ArgumentOutOfRangeException("value");
                file.Position = first+value;
            }
        }

        public override int Read(byte[] buffer,int offset,int count)
        {
            return file.Read(buffer,offset,(int)Math.Min(count,length-Position));
        }

        public override long Seek(long offset,SeekOrigin origin)
        {
            long basis = origin == SeekOrigin.Current ? Position : origin == SeekOrigin.End ? length : 0;
            Position = checked(basis+offset);
            return Position;
        }

        public override void Flush() {}
        public override void SetLength(long value) { throw new NotSupportedException(); }
        public override void Write(byte[] buffer,int offset,int count) { throw new NotSupportedException(); }
        protected override void Dispose(bool disposing)
        {
            if (disposing) file.Dispose();
            base.Dispose(disposing);
        }
    }


    static MediaResponse OpenLocalMedia(string path,string range,bool head)
    {
        FileStream file = null;
        try
        {
            file = new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete);
            long total = file.Length, from = 0, to = total-1;
            bool partial = range.Length > 0;
            if (partial && !ParseMediaRange(range,total,out from,out to))
                return MediaError(416,"Range Not Satisfiable","Content-Range: bytes */"+total);
            if (partial && range.EndsWith("-",StringComparison.Ordinal)) to = Math.Min(to,from+4*1024*1024-1);
            long length = to-from+1;
            string headers = "Content-Type: "+MediaType(path)+"\r\nAccept-Ranges: bytes\r\nContent-Length: "+length+
                "\r\nCache-Control: no-store\r\nCross-Origin-Resource-Policy: same-site";
            if (partial) headers += "\r\nContent-Range: bytes "+from+"-"+to+"/"+total;
            var response = new MediaResponse { Status = partial ? 206 : 200, Reason = partial ? "Partial Content" : "OK", Headers = headers };
            if (head) return response;
            response.Content = partial ? (Stream)new MediaRangeStream(file,from,length) : file;
            file = null;
            return response;
        }
        catch (IOException) { return MediaError(404,"Recording unavailable"); }
        catch (UnauthorizedAccessException) { return MediaError(403,"Access denied"); }
        finally { if (file != null) file.Dispose(); }
    }

    static bool ParseMediaRange(string header,long length,out long from,out long to)
    {
        from = 0; to = length-1;
        var match = ByteRange.Match(header);
        if (!match.Success || length == 0) return false;
        string first = match.Groups[1].Value, last = match.Groups[2].Value;
        if (first.Length == 0)
        {
            long suffix;
            if (!Int64.TryParse(last,out suffix) || suffix <= 0) return false;
            from = Math.Max(0,length-suffix);
        }
        else
        {
            if (!Int64.TryParse(first,out from) || from >= length) return false;
            long end;
            if (last.Length > 0)
            {
                if (!Int64.TryParse(last,out end) || end < from) return false;
                to = Math.Min(to,end);
            }
        }
        return true;
    }

    static string MediaType(string path)
    {
        switch (Path.GetExtension(path).ToLowerInvariant())
        {
            case ".mp4": case ".mov": case ".m4v": return "video/mp4";
            case ".webm": return "video/webm";
            case ".mkv": return "video/x-matroska";
            case ".m4a": return "audio/mp4";
            case ".png": return "image/png";
            default: return "application/octet-stream";
        }
    }
}
