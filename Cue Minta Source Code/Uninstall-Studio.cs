using Microsoft.Win32;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading;
using System.Windows.Forms;

internal static class StudioUninstall
{
    internal const string Manifest = "CueMinta.InstalledFiles.txt";
    internal const string RegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\DHRJWorks.CueMintaStudio";

    [STAThread]
    static int Main(string[] args)
    {
        bool quiet = args.Length == 1 && args[0] == "/quiet";
        if (args.Length != 0 && !quiet) return 2;
        if (!quiet && MessageBox.Show("Remove CueMinta Studio? Your projects, settings and exported files are kept.",
            "Uninstall CueMinta Studio", MessageBoxButtons.OKCancel) != DialogResult.OK) return 0;
        try
        {
            using (var mutex = new Mutex(false, @"Local\CueMinta.Studio.Unified"))
            {
                bool acquired;
                try { acquired = mutex.WaitOne(0); } catch (AbandonedMutexException) { acquired = true; }
                if (!acquired) throw new InvalidOperationException("Exit CueMinta Studio from the system tray first.");
                try
                {
                    var app = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","CueMinta Studio");
                    RemoveInstalledFiles(app);
                    File.Delete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"CueMinta Studio.lnk"));
                    using (var run = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run",true))
                        if (run != null) run.DeleteValue("CueMinta Studio",false);
                    Registry.CurrentUser.DeleteSubKey(RegistryPath,false);
                }
                finally { mutex.ReleaseMutex(); }
            }
            return 0;
        }
        catch (Exception ex)
        {
            if (!quiet) MessageBox.Show(ex.Message,"Uninstall CueMinta Studio",MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }

    internal static void RemoveInstalledFiles(string app)
    {
        if (!Directory.Exists(app)) return;
        if ((File.GetAttributes(app) & FileAttributes.ReparsePoint) != 0) throw new IOException("The app folder is a link.");
        string inventory = Path.Combine(app,Manifest);
        if (!File.Exists(inventory)) return;
        var directories = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var files = new List<string>();
        foreach (var relative in File.ReadAllLines(inventory))
        {
            if (Path.IsPathRooted(relative) || relative.IndexOf(':') >= 0 || relative.Split('\\','/').Any(part => part == ".." || part == "."))
                throw new IOException("The installer inventory has an invalid path.");
            var file = Path.GetFullPath(Path.Combine(app,relative));
            if (!file.StartsWith(app + Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))
                throw new IOException("The installer inventory has an invalid path.");
            for (var parent = Path.GetDirectoryName(file); !String.Equals(parent,app,StringComparison.OrdinalIgnoreCase); parent = Path.GetDirectoryName(parent))
            {
                if (Directory.Exists(parent) && (File.GetAttributes(parent) & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("An installed folder is a link.");
                directories.Add(parent);
            }
            files.Add(file);
        }
        foreach (var file in files)
            if (Directory.Exists(Path.GetDirectoryName(file))) File.Delete(file);
        File.Delete(inventory);
        foreach (var directory in directories.OrderByDescending(path => path.Length))
            if (Directory.Exists(directory) && !Directory.EnumerateFileSystemEntries(directory).Any()) Directory.Delete(directory);
        if (!Directory.EnumerateFileSystemEntries(app).Any()) Directory.Delete(app);
    }
}
