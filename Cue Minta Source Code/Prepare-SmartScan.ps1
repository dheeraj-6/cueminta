param([Parameter(Mandatory=$true)][string]$Destination, [string]$Cache = (Join-Path $env:TEMP 'CueMinta-SmartScanSdk'))
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Path $Cache,$Destination -Force | Out-Null
function Get-VerifiedAsset($Name, $Uri, $Hash) {
    $file = Join-Path $Cache $Name
    if (!(Test-Path -LiteralPath $file) -or (Get-FileHash -LiteralPath $file).Hash -ne $Hash) {
        $partial = "$file.download"
        try {
            & curl.exe -fsSL --retry 2 --max-time 90 -o $partial $Uri
            if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $partial).Hash -ne $Hash) {
                throw "Could not verify Smart Scan asset $Name."
            }
            Move-Item -LiteralPath $partial -Destination $file -Force
        } finally {
            if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial -Force }
        }
    }
    $file
}
$yam = 'https://huggingface.co/mydubber-org/yamnet-onnx/resolve/fc1697c7001385c7aead5a7411cf0474a4812a5d'
$silero = 'https://raw.githubusercontent.com/snakers4/silero-vad/v6.2.2'
$ort = 'https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@v1.22.0'
$assets = @(
    @('google-yamnet.onnx', "$yam/yamnet.onnx", '844EE869CA5426D12C6AA1876280C40099487BDA74827DA1CCBEEAFFBE7143DD'),
    @('YAMNet-LICENSE.txt', "$yam/LICENSE", '4F10ACC209ADDACFAD28293315C74C4CD648F771EE1263A748F1781D1E0265E4'),
    @('YAMNet-README.md', "$yam/README.md", 'A0B2A6124EAD1D6993A132E2657F0552E31BD90812FEFA715FC9518E33440216'),
    @('YAMNet-labels.csv', "$yam/yamnet_class_map.csv", 'CDF24D193E196D9E95912A2667051AE203E92A2BA09449218CCB40EF787C6DF2'),
    @('silero-sequence.onnx', "$silero/src/silero_vad/data/silero_vad_16k_sequence.onnx", '9CCDACC4719D8AA7E45A77536BFABEC45A03BA1F2FAD5E241AB4060B24238A85'),
    @('Silero-LICENSE.txt', "$silero/LICENSE", '2E63E9A38B6E8FC0C7BC37CE174CACA1862870856C6DAF5697CFB785E925520B'),
    @('ORT-pinned-license.txt', "$ort/LICENSE", '2F07C72751AED99790B8A4869CF2311DF85A860B22DED05FA22803587A48922C'),
    @('ORT-pinned-notices.txt', "$ort/ThirdPartyNotices.txt", 'E9E90971A8E75A9A8AC0C6412E29C1202D079998389915AA485F46C816C3B4CC')
)
foreach ($asset in $assets) {
    Copy-Item -LiteralPath (Get-VerifiedAsset @asset) -Destination $Destination -Force
}
$archive = Get-VerifiedAsset 'onnxruntime-web.tgz' 'https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0.tgz' 'E293551F9D36D003E293D0F2937FEE7B3DFDCEF76D71D1449B55E2D4157C7AEA'
$runtimeFiles = 'ort.webgpu.min.js','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm'
$entries = $runtimeFiles | ForEach-Object { "package/dist/$_" }
& tar.exe -xf $archive -C $Cache @entries
if ($LASTEXITCODE -ne 0) { throw 'Could not unpack the Smart Scan runtime.' }
foreach ($file in $runtimeFiles) {
    Copy-Item -LiteralPath (Join-Path $Cache "package\dist\$file") -Destination $Destination -Force
}
