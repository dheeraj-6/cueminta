using System;
using System.IO;
using System.Security.Cryptography;
using System.Web.Script.Serialization;

internal static class ReleaseChecks
{
    static void Require(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    static string Json(string tag, string url, string digest, long size, bool prerelease = false, string assetName = null)
    {
        return new JavaScriptSerializer().Serialize(new
        {
            tag_name = tag,
            prerelease,
            draft = false,
            assets = new[]
            {
                new { name = assetName ?? ReleaseInfo.PortableAsset, state = "uploaded", browser_download_url = url, digest, size }
            }
        });
    }

    static void RejectIntegrity(byte[] content, long size, string digest, string message)
    {
        using (var input = new MemoryStream(content))
        using (var output = new MemoryStream())
        {
            try { StudioUpdates.CopyVerified(input, output, size, digest).GetAwaiter().GetResult(); }
            catch (IOException) { return; }
        }
        throw new InvalidOperationException(message);
    }

    static void Main()
    {
        var bytes = new byte[150000];
        new Random(691).NextBytes(bytes);
        string hash;
        using (var sha = SHA256.Create()) hash = BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "");
        const string newer = "v1.2.3";
        string url = ReleaseInfo.ReleasesUrl + "/download/" + newer + "/" + ReleaseInfo.PortableAsset;
        string digest = "sha256:" + hash;
        var available = StudioUpdates.Parse(Json(newer, url, digest, bytes.Length));
        Require(available.Published && available.Available && available.Archive != null && available.Sha256 == hash,
            "A valid stable release was not accepted.");
        var current = StudioUpdates.Parse(Json("v" + ReleaseInfo.Version, url, digest, bytes.Length));
        Require(current.Published && !current.Available && current.Archive == null, "The installed version was offered.");
        Require(StudioUpdates.Parse(Json(newer, url, "", bytes.Length)).Archive == null, "An unverifiable ZIP archive was offered.");
        Require(StudioUpdates.Parse(Json(newer, url, digest, 0)).Archive == null, "An empty ZIP archive was offered.");
        Require(StudioUpdates.Parse(Json(newer, "https://example.org/file.zip", digest, bytes.Length)).Archive == null,
            "A ZIP archive outside the configured repository was offered.");
        Require(StudioUpdates.Parse(Json(newer, url.Replace(ReleaseInfo.Repository, "other-org/other-repo"), digest, bytes.Length)).Archive == null,
            "A ZIP archive from another GitHub repository was offered.");
        Require(StudioUpdates.Parse(Json(newer, url, digest, bytes.Length, false, "CueMinta-Studio-Setup-x64.exe")).Archive == null,
            "The updater accepted an installer instead of a portable ZIP.");
        bool prereleaseRejected = false;
        try { StudioUpdates.Parse(Json(newer, url, digest, bytes.Length, true)); }
        catch (IOException) { prereleaseRejected = true; }
        Require(prereleaseRejected, "A prerelease was offered.");
        Require(StudioUpdates.TrustedDownload(new Uri("https://release-assets.githubusercontent.com/file")) &&
            !StudioUpdates.TrustedDownload(new Uri("http://github.com/file")) &&
            !StudioUpdates.TrustedDownload(new Uri("https://github.com.example.org/file")) &&
            !StudioUpdates.TrustedDownload(new Uri("https://github.com:8443/file")),
            "The download redirect allowlist is incorrect.");

        using (var output = new MemoryStream())
        {
            StudioUpdates.CopyVerified(new MemoryStream(bytes), output, bytes.Length, hash.ToLowerInvariant())
                .GetAwaiter().GetResult();
            Require(output.Length == bytes.Length, "The valid payload was truncated.");
        }
        RejectIntegrity(bytes, bytes.Length, new string('0', 64), "A corrupt ZIP archive was accepted.");
        RejectIntegrity(bytes, bytes.Length - 1, hash, "An oversized ZIP archive was accepted.");
        RejectIntegrity(bytes, bytes.Length + 1, hash, "A truncated ZIP archive was accepted.");

        string partial = Path.GetTempFileName();
        string finished = partial + ".verified";
        try
        {
            StudioUpdates.MarkInternetOrigin(partial);
            File.Move(partial, finished);
            Console.WriteLine("PASS release metadata, host checks, checksum rejection, and Windows internet-origin write");
        }
        finally
        {
            if (File.Exists(partial)) File.Delete(partial);
            if (File.Exists(finished)) File.Delete(finished);
        }
    }
}
