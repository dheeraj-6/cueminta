using System.Reflection;

[assembly: AssemblyCompany("DHRJ Works")]
[assembly: AssemblyProduct("CueMinta Studio")]
[assembly: AssemblyCopyright("Copyright (c) DHRJ Works")]
[assembly: AssemblyVersion("0.1.1.0")]
[assembly: AssemblyFileVersion("0.1.1.0")]

internal static class ReleaseInfo
{
    internal const string Version = "0.1.1";
    internal const string Repository = "dheeraj-6/cueminta";
    internal const string PortableAsset = "CueMinta-Studio-Windows-x64.zip";
    internal const string Publisher = "DHRJ Works";
    internal static string ReleasesUrl { get { return "https://github.com/" + Repository + "/releases"; } }
}
