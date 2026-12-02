param(
    [string]$BuildDirectory = (Join-Path $PSScriptRoot 'dist\expanded'),
    [string]$WebViewOffline = (Join-Path $env:TEMP 'CueMintaInstaller\MicrosoftEdgeWebView2RuntimeInstallerX64.exe'),
    [string]$Output = (Join-Path $PSScriptRoot 'dist\installer\CueMinta Studio Setup.exe'),
    [string]$Compiler,
    [string]$Metadata = (Join-Path $PSScriptRoot 'ReleaseInfo.cs'),
    [switch]$UseWindowsRuntime,
    [switch]$Deterministic
)
$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath $BuildDirectory).Path
$exe = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
New-Item -ItemType Directory -Force -Path (Split-Path $exe) | Out-Null
if (!$UseWindowsRuntime) {
    $runtime = (Resolve-Path -LiteralPath $WebViewOffline).Path
    $signature = Get-AuthenticodeSignature -LiteralPath $runtime
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Microsoft') {
        throw 'Use a Microsoft-signed Evergreen WebView2 x64 standalone installer.'
    }
}

Add-Type -AssemblyName System.IO.Compression,System.IO.Compression.FileSystem
function Add-PayloadFile($Archive, $Path, $Name, $Compression) {
    $entry = $Archive.CreateEntry($Name, $Compression)
    $entry.LastWriteTime = [DateTimeOffset]::new(2000, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
    $inputFile = [IO.File]::OpenRead($Path)
    try {
        $stream = $entry.Open()
        try { $inputFile.CopyTo($stream) } finally { $stream.Dispose() }
    } finally { $inputFile.Dispose() }
}

$topLevel = @(
    'CueMinta Studio.exe', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll',
    'WebView2Loader.dll', 'QRCoder.dll', 'Encoders.ps1', 'Export-CueMintaClip.ps1',
    'Sequence-CueMinta.ps1', 'Test-StudioEncoders.ps1', 'LICENSE.txt'
)
$uninstallDirectory = Join-Path $env:TEMP ("CueMinta-uninstall-"+[guid]::NewGuid())
$uninstall = Join-Path $uninstallDirectory 'CueMinta Studio Uninstall.exe'
$payload = Join-Path $env:TEMP ('CueMinta-setup-'+[guid]::NewGuid()+'.zip')
try {
    $archive = [IO.Compression.ZipFile]::Open($payload, [IO.Compression.ZipArchiveMode]::Create)
    try {
        [string[]]$names = @(Get-ChildItem -LiteralPath $source -File -Recurse | ForEach-Object {
            $_.FullName.Substring($source.Length + 1).Replace('\','/')
        } | Where-Object {
            $_ -cin $topLevel -or $_ -cmatch '^(ui/[^/]+|ui/smart-scan-models/[^/]+|licenses/[^/]+\.(txt|md))$'
        })
        [Array]::Sort($names, [StringComparer]::Ordinal)
        foreach ($name in $names) {
            Add-PayloadFile $archive (Join-Path $source $name) $name ([IO.Compression.CompressionLevel]::Optimal)
        }
        if (!$UseWindowsRuntime) {
            Add-PayloadFile $archive $runtime 'MicrosoftEdgeWebView2RuntimeInstallerX64.exe' ([IO.Compression.CompressionLevel]::NoCompression)
        }
    } finally { $archive.Dispose() }

    $csc = if ($Compiler) { $Compiler } else { Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe' }
    $options = @('/optimize+')
    if ($Deterministic) { $options += '/deterministic+',"/pathmap:$PSScriptRoot=/_/src,$(Split-Path $Metadata)=/_/build" }
    New-Item -ItemType Directory -Path $uninstallDirectory | Out-Null
    $uninstallSource = Join-Path $PSScriptRoot 'Uninstall-Studio.cs'
    & $csc @options /nologo /target:winexe /platform:x64 /main:StudioUninstall "/out:$uninstall" /reference:System.Windows.Forms.dll $Metadata $uninstallSource
    if ($LASTEXITCODE) { throw 'CueMinta uninstaller did not compile.' }
    $icon = Join-Path $PSScriptRoot 'CueMinta.ico'
    & $csc @options /nologo /target:winexe /platform:x64 /main:StudioSetup "/out:$exe" "/win32icon:$icon" "/resource:$payload,CueMinta.Payload" "/resource:$uninstall,CueMinta.Uninstall" /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /reference:System.Windows.Forms.dll $Metadata $uninstallSource (Join-Path $PSScriptRoot 'Setup-Studio.cs')
    if ($LASTEXITCODE) { throw 'CueMinta Setup did not compile.' }
    $verification = Start-Process -FilePath $exe -ArgumentList '--verify-package' -PassThru -Wait
    if ($verification.ExitCode) { throw 'The standalone package failed verification.' }
    Get-Item -LiteralPath $exe
} finally {
    if (Test-Path -LiteralPath $uninstall) { Remove-Item -LiteralPath $uninstall -Force }
    if (Test-Path -LiteralPath $uninstallDirectory) { [IO.Directory]::Delete($uninstallDirectory) }
    if (Test-Path -LiteralPath $payload) { Remove-Item -LiteralPath $payload -Force }
}
