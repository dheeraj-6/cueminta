param([string]$ToolsDirectory)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'Encoders.ps1')
$ffmpeg = if ($ToolsDirectory) {
    (Get-Item -LiteralPath (Join-Path $ToolsDirectory 'ffmpeg.exe')).FullName
} else {
    (Get-Command ffmpeg.exe -CommandType Application).Source
}
foreach ($encoder in (Get-CueMintaEncoderCandidates)) {
    if (Test-CueMintaEncoder $ffmpeg $encoder) { $encoder }
}
