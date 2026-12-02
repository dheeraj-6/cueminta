using System;
using System.Collections.Generic;
using System.IO;

internal static class InstallerRollbackCheck
{
    static int Main()
    {
        var directories=new HashSet<string>{"installed","staging"};
        try
        {
            StudioSetup.Promote("staging","installed","backup",(from,to)=>{
                if(from=="staging")throw new IOException("Promote failed");
                if(from=="backup")throw new UnauthorizedAccessException("Restore denied");
                directories.Remove(from);
                directories.Add(to);
            },directories.Contains);
            return 1;
        }
        catch(IOException ex)
        {
            if(!directories.Contains("backup") || !ex.Message.Contains("preserved at backup"))return 2;
            return 0;
        }
    }
}
