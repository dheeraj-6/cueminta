param([string]$ToolsDirectory, [string]$WebViewSdk = (Join-Path $env:TEMP 'CueMinta-WebView2'), [string]$OutputDirectory, [string]$QrSdk = (Join-Path $env:TEMP 'CueMinta-QRCoder'), [string]$Compiler, [string]$Metadata, [switch]$Deterministic)
$ErrorActionPreference = 'Stop'
$dist = if ($OutputDirectory) { $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory) } else { Join-Path $PSScriptRoot 'dist\expanded' }
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$csc = if ($Compiler) { $Compiler } else { Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe' }
if (!$Metadata) { $Metadata = Join-Path $PSScriptRoot 'ReleaseInfo.cs' }
$compilerOptions = @('/optimize+')
if ($Deterministic) { $compilerOptions += '/deterministic+',"/pathmap:$PSScriptRoot=/_/src,$(Split-Path $Metadata)=/_/build" }
$exe = Join-Path $dist 'CueMinta Studio.exe'
$references = foreach ($name in 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll') {
    $path = Join-Path $WebViewSdk "lib\net462\$name"
    Copy-Item -LiteralPath $path -Destination $dist -Force
    "/reference:$path"
}
Copy-Item -LiteralPath (Join-Path $WebViewSdk 'runtimes\win-x64\native\WebView2Loader.dll') -Destination $dist -Force
$qrLibrary = Join-Path $QrSdk 'lib\net40\QRCoder.dll'
Copy-Item -LiteralPath $qrLibrary -Destination $dist -Force
$appIcon = Join-Path $PSScriptRoot 'CueMinta.ico'
& $csc @compilerOptions $Metadata (Join-Path $PSScriptRoot 'StudioUpdates.cs') "/win32icon:$appIcon" "/reference:$qrLibrary" @references /reference:System.Web.Extensions.dll /reference:System.IO.Compression.dll /reference:System.Security.dll /reference:Microsoft.VisualBasic.dll /nologo /target:winexe /platform:x64 "/out:$exe" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll (Join-Path $PSScriptRoot 'StudioShell.cs') (Join-Path $PSScriptRoot 'StudioChrome.cs') (Join-Path $PSScriptRoot 'ObsConnection.cs') (Join-Path $PSScriptRoot 'PhoneRemote.cs') (Join-Path $PSScriptRoot 'SmartScanMedia.cs') (Join-Path $PSScriptRoot 'StudioMedia.cs') (Join-Path $PSScriptRoot 'StudioEditTools.cs') (Join-Path $PSScriptRoot 'StudioRender.cs')
if ($LASTEXITCODE -ne 0) { throw 'CueMinta Studio build failed.' }
$ui = Join-Path $dist 'ui'
New-Item -ItemType Directory -Force -Path $ui | Out-Null
Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'ui') -File | Copy-Item -Destination $ui -Force
& (Join-Path $PSScriptRoot 'Prepare-SmartScan.ps1') -Destination (Join-Path $ui 'smart-scan-models')
if ($ToolsDirectory) {
    $tools = Join-Path $dist 'tools'
    New-Item -ItemType Directory -Force -Path $tools | Out-Null
    foreach ($name in 'ffmpeg.exe', 'ffprobe.exe') {
        Copy-Item -LiteralPath (Join-Path $ToolsDirectory $name) -Destination $tools -Force
    }
}
Write-Output $exe
