using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal sealed class StudioUpdates
{
    const long MaxArchiveBytes = 1024L * 1024 * 1024;
    static readonly Regex StableTag = new Regex(@"^v?(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$");
    static readonly Regex DigestPattern = new Regex(@"^sha256:([a-fA-F0-9]{64})$");

    static StudioUpdates()
    {
        // GitHub requires TLS 1.2 or newer. The legacy target defaults to older protocols.
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
    }

    internal sealed class Release
    {
        internal string Version, Sha256;
        internal Uri Archive;
        internal long Size;
        internal bool Available, Published;
    }

    internal static async Task<Release> Check()
    {
        var request = Request(new Uri("https://api.github.com/repos/" + ReleaseInfo.Repository + "/releases/latest"),
            "application/vnd.github+json");
        request.Headers["X-GitHub-Api-Version"] = "2022-11-28";
        try
        {
            using (var response = await Response(request, 10000))
            using (var body = response.GetResponseStream())
            using (var reader = new StreamReader(body))
            {
                char[] buffer = new char[256 * 1024];
                int count = await Deadline(request, reader.ReadBlockAsync(buffer, 0, buffer.Length), 10000);
                if (count == buffer.Length) throw new IOException("The GitHub release response exceeds the size limit.");
                return Parse(new string(buffer, 0, count));
            }
        }
        catch (WebException ex)
        {
            using (var response = ex.Response as HttpWebResponse)
            {
                if (response != null && response.StatusCode == HttpStatusCode.NotFound)
                    return new Release { Version = ReleaseInfo.Version };
            }
            throw new IOException("Could not check GitHub releases. Try again later.", ex);
        }
    }

    internal static Release Parse(string payload)
    {
        var release = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(payload);
        var tag = StringValue(release, "tag_name");
        Version version;
        if (!StableTag.IsMatch(tag) || !Version.TryParse(tag.TrimStart('v'), out version) ||
            StringValue(release, "draft") == "True" || StringValue(release, "prerelease") == "True")
            throw new IOException("GitHub did not return a stable CueMinta Studio release.");

        var result = new Release { Published = true, Version = version.ToString(), Available = version > new Version(ReleaseInfo.Version) };
        object assets;
        var entries = release.TryGetValue("assets", out assets) ? assets as IList : null;
        if (!result.Available || entries == null) return result;

        foreach (var entry in entries)
        {
            var asset = entry as Dictionary<string, object>;
            if (asset == null || StringValue(asset, "name") != ReleaseInfo.PortableAsset ||
                StringValue(asset, "state") != "uploaded") continue;

            var expected = new Uri(ReleaseInfo.ReleasesUrl + "/download/" + tag + "/" + ReleaseInfo.PortableAsset);
            var digest = DigestPattern.Match(StringValue(asset, "digest"));
            long size;
            if (StringValue(asset, "browser_download_url") != expected.AbsoluteUri || !digest.Success ||
                !long.TryParse(StringValue(asset, "size"), NumberStyles.None, CultureInfo.InvariantCulture, out size) ||
                size <= 0 || size > MaxArchiveBytes) continue;

            result.Archive = expected;
            result.Sha256 = digest.Groups[1].Value;
            result.Size = size;
            break;
        }
        return result;
    }

    internal static async Task<string> Download(Release release, string dataDirectory)
    {
        if (release == null || !release.Available || release.Archive == null)
            throw new InvalidOperationException("Check for an update with a verified ZIP archive first.");

        string directory = Path.Combine(dataDirectory, "Updates");
        Directory.CreateDirectory(directory);
        string partial = Path.Combine(directory, Guid.NewGuid().ToString("N") + ".part");
        string finished = Path.Combine(directory, "CueMinta-Studio-" + release.Version + "-Windows-x64.zip");
        try
        {
            await DownloadVerifiedZip(release.Archive, partial, release.Size, release.Sha256);

            // Retain Windows internet-origin checks when the user opens the downloaded file.
            MarkInternetOrigin(partial);
            if (File.Exists(finished))
                finished = Path.Combine(directory, "CueMinta-Studio-" + release.Version + "-" + Guid.NewGuid().ToString("N") + "-Windows-x64.zip");
            File.Move(partial, finished);
            return finished;
        }
        finally
        {
            if (File.Exists(partial)) File.Delete(partial);
        }
    }

    internal static async Task DownloadVerifiedZip(Uri uri, string partial, long size, string digest, Action<int> progress = null)
    {
        for (int redirect = 0; redirect < 5; redirect++)
        {
            if (!TrustedDownload(uri)) throw new IOException("GitHub redirected to an unexpected download location.");
            var request = Request(uri, "application/octet-stream");
            using (var response = await Response(request, 30000).ConfigureAwait(false))
            {
                int code = (int)response.StatusCode;
                if (code >= 300 && code < 400)
                {
                    Uri next;
                    if (!Uri.TryCreate(uri, response.Headers[HttpResponseHeader.Location], out next))
                        throw new IOException("GitHub returned an invalid download redirect.");
                    uri = next;
                    continue;
                }
                if (response.StatusCode != HttpStatusCode.OK ||
                    (response.ContentLength >= 0 && response.ContentLength != size))
                    throw new IOException("The ZIP archive download size does not match the release.");
                using (var input = response.GetResponseStream())
                using (var output = new FileStream(partial, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    await CopyVerified(input, output, size, digest, request, progress).ConfigureAwait(false);
                return;
            }
        }
        throw new IOException("The ZIP archive download exceeded the GitHub redirect limit.");
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFile(string path, uint access, uint share, IntPtr security,
        uint disposition, uint attributes, IntPtr template);

    internal static void MarkInternetOrigin(string path)
    {
        using (var handle = CreateFile(path + ":Zone.Identifier", 0x40000000, 0, IntPtr.Zero, 2, 0x80, IntPtr.Zero))
        {
            if (handle.IsInvalid) throw new IOException("Could not preserve the archive's Windows internet-origin information.",
                new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()));
            using (var stream = new FileStream(handle, FileAccess.Write))
            using (var writer = new StreamWriter(stream, System.Text.Encoding.ASCII))
                writer.Write("[ZoneTransfer]\r\nZoneId=3\r\n");
        }
    }

    internal static async Task CopyVerified(Stream input, Stream output, long size, string digest, HttpWebRequest request = null, Action<int> progress = null)
    {
        var buffer = new byte[128 * 1024];
        long written = 0;
        int lastPercent = 0;
        using (var sha = SHA256.Create())
        {
            while (true)
            {
                var read = input.ReadAsync(buffer, 0, buffer.Length);
                var count = request == null ? await read.ConfigureAwait(false) :
                    await Deadline(request, read, 30000).ConfigureAwait(false);
                if (count == 0) break;
                written += count;
                if (written > size) throw new IOException("The ZIP archive exceeds the release size.");
                sha.TransformBlock(buffer, 0, count, buffer, 0);
                await output.WriteAsync(buffer, 0, count).ConfigureAwait(false);
                if (progress != null)
                {
                    int percent = (int)(written * 100 / size);
                    if (percent != lastPercent)
                    {
                        lastPercent = percent;
                        progress(percent);
                    }
                }
            }
            sha.TransformFinalBlock(new byte[0], 0, 0);
            if (written != size || !String.Equals(BitConverter.ToString(sha.Hash).Replace("-", ""), digest, StringComparison.OrdinalIgnoreCase))
                throw new IOException("The ZIP archive failed SHA-256 or size verification.");
        }
    }

    internal static bool TrustedDownload(Uri uri)
    {
        return uri != null && uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort && uri.UserInfo.Length == 0 &&
            (uri.Host == "github.com" || uri.Host == "release-assets.githubusercontent.com" || uri.Host == "objects.githubusercontent.com");
    }

    static HttpWebRequest Request(Uri uri, string accept)
    {
        var request = (HttpWebRequest)WebRequest.Create(uri);
        request.UserAgent = "CueMinta-Studio/" + ReleaseInfo.Version;
        request.Accept = accept;
        request.AllowAutoRedirect = false;
        return request;
    }

    static async Task<HttpWebResponse> Response(HttpWebRequest request, int milliseconds)
    {
        return (HttpWebResponse)await Deadline(request, request.GetResponseAsync(), milliseconds).ConfigureAwait(false);
    }

    static async Task<T> Deadline<T>(HttpWebRequest request, Task<T> operation, int milliseconds)
    {
        using (var cancel = new System.Threading.CancellationTokenSource())
        {
            if (await Task.WhenAny(operation, Task.Delay(milliseconds, cancel.Token)).ConfigureAwait(false) != operation)
            {
                request.Abort();
                // Observe the abort so a later fault cannot go unobserved.
                try { await operation.ConfigureAwait(false); } catch (WebException) { } catch (IOException) { }
                throw new IOException("The connection to GitHub timed out.");
            }
            cancel.Cancel();
            return await operation.ConfigureAwait(false);
        }
    }

    static string StringValue(Dictionary<string, object> values, string key)
    {
        object value;
        return values.TryGetValue(key, out value) ? Convert.ToString(value, CultureInfo.InvariantCulture) : "";
    }
}
