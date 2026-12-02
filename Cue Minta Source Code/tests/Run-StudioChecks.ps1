param([string]$BuildDirectory = ".\dist\expanded", [string]$ToolsDirectory = $env:CUEMINTA_FFMPEG_DIR)
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (!$ToolsDirectory) {
    $local = Join-Path $BuildDirectory 'tools'
    if (Test-Path -LiteralPath (Join-Path $local 'ffmpeg.exe')) { $ToolsDirectory = $local }
    else {
        $found = Get-Command ffmpeg.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { $ToolsDirectory = Split-Path -Parent $found.Source }
    }
}
if (!$ToolsDirectory) { throw 'Pass -ToolsDirectory with the separately installed FFmpeg bin folder.' }
$ToolsDirectory = (Resolve-Path -LiteralPath $ToolsDirectory).ProviderPath
foreach ($name in 'ffmpeg.exe','ffprobe.exe') {
    if (!(Test-Path -LiteralPath (Join-Path $ToolsDirectory $name) -PathType Leaf)) { throw "Missing $name in the FFmpeg folder." }
}
$test=Join-Path $env:TEMP ('CueMinta-qa-'+[guid]::NewGuid())
Copy-Item -LiteralPath $BuildDirectory -Destination $test -Recurse
$oldProfile=$env:WEBVIEW2_USER_DATA_FOLDER
$oldResult=$env:CUEMINTA_TEST_RESULT
$env:WEBVIEW2_USER_DATA_FOLDER=Join-Path $test 'profile'
$env:CUEMINTA_TEST_RESULT=Join-Path $test 'result.json'
$smokeOutput=Join-Path $test 'smoke-export.mp4'
$outputJs=$smokeOutput|ConvertTo-Json -Compress
$check=Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'desktop-check.js')
$scanFixturePath=Join-Path $test 'smart-scan-fixture.webm'
$check=$check.Replace('SMART_FIXTURE',($scanFixturePath|ConvertTo-Json -Compress))
$check=$check.Replace('OUTPUT',$outputJs)
$player=Get-Content -Raw -Encoding UTF8 (Join-Path $test 'ui\player.js')
$playerCheck=(Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot 'player-check.js')).Replace('/* PLAYER_SOURCE */',$player)
$check=$playerCheck+[Environment]::NewLine+$check
Add-Content -LiteralPath (Join-Path $test 'ui\studio.js') -Value $check -Encoding UTF8
$code=Get-Content -Raw -Encoding UTF8 'StudioShell.cs'
$code=$code.Replace('                case "clipboardRead":','                case "testMediaRanges": data=TestMediaRanges(); break; case "testCloseMini": Close(); break; case "testUiZoom": view.ZoomFactor=Num(msg,"zoom"); break; case "testUiWheel": await view.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",json.Serialize(new { type="mouseWheel",x=Num(msg,"x"),y=Num(msg,"y"),deltaX=0,deltaY=663 })); break; case "testUiPageDown": await view.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchKeyEvent",json.Serialize(new { type="rawKeyDown",key="PageDown",code="PageDown",windowsVirtualKeyCode=34 })); await view.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchKeyEvent",json.Serialize(new { type="keyUp",key="PageDown",code="PageDown",windowsVirtualKeyCode=34 })); break; case "testFitSize": WindowState=FormWindowState.Normal; ClientSize=new System.Drawing.Size(ScaleChrome((int)Num(msg,"width")),ScaleChrome((int)Num(msg,"height"))); break; case "testFitScreenshot": using(var picture=File.Create(Environment.GetEnvironmentVariable("CUEMINTA_TEST_RESULT")+".png")) await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,picture); break; case "testScanScreenshot": using(var picture=File.Create(Environment.GetEnvironmentVariable("CUEMINTA_TEST_RESULT")+".smart.png")) await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,picture); break; case "testTrayClick": IntegrationChecks.TrayClick(tray,1); data=trayClickTimer.Interval; break; case "testTrayVisible": data=Visible; break; case "testTrayDoubleClick": IntegrationChecks.TrayClick(tray,2); data=trayClickTimer.Interval; break; case "testPhone": data=IntegrationChecks.PhoneDeadline() && await IntegrationChecks.Phone(); break; case "testPreviewExists": data=File.Exists(Path.Combine(staging,Path.GetFileName(TextOf(msg,"name")))); break; case "testObsPort": data=IntegrationChecks.StartObs(initialFile); break; case "testResult": File.WriteAllText(Environment.GetEnvironmentVariable("CUEMINTA_TEST_RESULT"), TextOf(msg,"result")); break;' + [Environment]::NewLine + '                case "clipboardRead":')
$code=[regex]::Replace($code,'(void ShowStartupError\(Exception ex\)\r?\n    \{)','$1' + [Environment]::NewLine + '        File.WriteAllText(Environment.GetEnvironmentVariable("CUEMINTA_TEST_RESULT"),json.Serialize(new { error = ex.Message }));')
$code=$code.Replace('CueMinta.Studio.Activate','CueMinta.QA.Activate.'+[guid]::NewGuid()).Replace('CueMinta.Studio.Unified','CueMinta.QA.Instance.'+[guid]::NewGuid())
$code=$code.Replace('Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CueMinta Studio")','Path.Combine(Path.GetDirectoryName(Environment.GetEnvironmentVariable("CUEMINTA_TEST_RESULT")), "data")')
$file=Join-Path $test 'TestShell.cs'
Set-Content -LiteralPath $file -Value $code -Encoding UTF8
$exe=Join-Path $test 'smoke.exe'
$csc=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$core=Join-Path $test 'Microsoft.Web.WebView2.Core.dll'
$qr=Join-Path $test 'QRCoder.dll'
$forms=Join-Path $test 'Microsoft.Web.WebView2.WinForms.dll'
& $csc /nologo /target:winexe /platform:x64 "/out:$exe" "/reference:$core" "/reference:$forms" "/reference:$qr" /reference:System.Security.dll /reference:Microsoft.VisualBasic.dll /reference:System.Web.Extensions.dll /reference:System.IO.Compression.dll /reference:System.Windows.Forms.dll /reference:System.Drawing.dll $file (Join-Path (Get-Location) 'ReleaseInfo.cs') (Join-Path (Get-Location) 'StudioUpdates.cs') (Join-Path (Get-Location) 'StudioChrome.cs') (Join-Path (Get-Location) 'ObsConnection.cs') (Join-Path (Get-Location) 'PhoneRemote.cs') (Join-Path (Get-Location) 'SmartScanMedia.cs') (Join-Path (Get-Location) 'StudioMedia.cs') (Join-Path (Get-Location) 'StudioEditTools.cs') (Join-Path (Get-Location) 'StudioRender.cs') (Join-Path (Get-Location) 'tests\IntegrationChecks.cs')
if($LASTEXITCODE){throw 'Smoke-test compilation failed'}
$rollbackExe=Join-Path $test 'InstallerRollbackCheck.exe'
& $csc /nologo /main:InstallerRollbackCheck "/out:$rollbackExe" /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /reference:System.Windows.Forms.dll (Join-Path (Get-Location) 'ReleaseInfo.cs') (Join-Path (Get-Location) 'Setup-Studio.cs') (Join-Path (Get-Location) 'Uninstall-Studio.cs') (Join-Path (Get-Location) 'tests\InstallerRollbackCheck.cs')
if($LASTEXITCODE){throw 'Installer rollback check did not compile.'}
& $rollbackExe
if($LASTEXITCODE){throw 'Installer failed to preserve the backup after a failed rollback.'}
'PASS installer backup preservation'
$releaseCheck=Join-Path $test 'ReleaseChecks.exe'
& $csc /nologo "/out:$releaseCheck" /reference:System.Web.Extensions.dll 'ReleaseInfo.cs' 'StudioUpdates.cs' 'tests\ReleaseChecks.cs'
if($LASTEXITCODE){throw 'Release checks did not compile.'}
& $releaseCheck
if($LASTEXITCODE){throw 'Release checks failed.'}
$nativeCheck = Join-Path $test 'NativeRenderChecks.exe'
& $csc /nologo /platform:x64 "/out:$nativeCheck" /reference:System.Web.Extensions.dll /reference:Microsoft.VisualBasic.dll 'StudioRender.cs' 'tests\NativeRenderChecks.cs'
if ($LASTEXITCODE) { throw 'Native renderer tests did not compile.' }
& $nativeCheck (Join-Path $ToolsDirectory 'ffmpeg.exe') (Join-Path $ToolsDirectory 'ffprobe.exe') (Join-Path $test 'native-render')
if ($LASTEXITCODE) { throw 'Native renderer tests failed.' }
$fixture=Join-Path $test 'fixture.mkv'
$ffmpeg=Join-Path $ToolsDirectory 'ffmpeg.exe'
$ffprobe=Join-Path $ToolsDirectory 'ffprobe.exe'
& $ffmpeg -v error -f lavfi -i 'color=blue:size=640x360:rate=24,drawbox=x=0:y=0:w=640:h=180:color=red:t=fill' -f lavfi -i 'sine=frequency=440' -f lavfi -i 'sine=frequency=880' -map 0:v -map 1:a -map 2:a -t 12 -threads:v 2 -c:v libx264 -preset ultrafast -g 48 -sc_threshold 0 -c:a aac $fixture
if($LASTEXITCODE){throw 'Could not generate test media'}
$scanFixture=Join-Path $test 'smart-scan-fixture.webm'
$scanSpeech=Join-Path $test 'smart-scan-speech.wav'
Add-Type -AssemblyName System.Speech
$voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $voice.SetOutputToWaveFile($scanSpeech)
    $voice.Speak('This is a test of local audio analysis. The next moment in this recording contains speech. We pause between statements, and then we continue speaking so that the detector can find the next sentence. This is the final test sentence.')
} finally {$voice.Dispose()}
& $ffmpeg -v error -f lavfi -i 'color=blue:size=320x180:rate=25' -i $scanSpeech -map 0:v -map 1:a -af 'adelay=2000,apad' -t 20 -threads:v 1 -c:v libvpx -pix_fmt yuv420p -deadline realtime -cpu-used 8 -c:a libopus $scanFixture
if($LASTEXITCODE){throw 'Could not create speech fixture for Smart Scan.'}

Copy-Item -LiteralPath 'Encoders.ps1','Export-CueMintaClip.ps1','Sequence-CueMinta.ps1' -Destination $test
. (Join-Path $test 'Encoders.ps1')
if ((Get-CueMintaProbeRate ([pscustomobject]@{avg_frame_rate='60000/2002';r_frame_rate='30/1'})) -ne '30000/1001') { throw 'The encoder probe did not preserve source frame rate.' }
if (-not (Test-CueMintaEncoder $ffmpeg Cpu 2160 3840 '24/1')) { throw 'CPU failed its vertical 4K probe.' }
if ((Get-CueMintaThreadBudget 8 $false) -ne 8 -or (Get-CueMintaThreadBudget 8 $true) -ne 2) { throw 'The thread setting or OBS limit was lost.' }
$encoderCache=Join-Path $test 'encoder-cache'
$profilePath=Get-CueMintaEncoderCachePath $encoderCache 'qa-driver-version1' Nvidia 2160 3840 '24/1'
if ($profilePath -eq (Get-CueMintaEncoderCachePath $encoderCache 'qa-driver-version2' Nvidia 2160 3840 '24/1') -or
    $profilePath -eq (Get-CueMintaEncoderCachePath $encoderCache 'qa-driver-version1' Nvidia 3840 2160 '24/1') -or
    $profilePath -eq (Get-CueMintaEncoderCachePath $encoderCache 'qa-driver-version1' Nvidia 2160 3840 '60/1')) { throw 'Encoder cache ignored a driver or output profile change.' }
Set-CueMintaEncoderCheck $profilePath $true
if (!(Get-CueMintaEncoderCheck 'missing.exe' Nvidia 2160 3840 '24/1' $profilePath)) { throw 'A successful encoder probe was not cached.' }
Set-CueMintaEncoderCheck $profilePath $false
if ((Get-Content -Raw -LiteralPath $profilePath | ConvertFrom-Json).works -ne $false) { throw 'A failing encoder was not invalidated.' }
'PASS encoder profile, cache and thread settings'

$fallback=Join-Path $test 'encoder-fallback'
[void][IO.Directory]::CreateDirectory($fallback)
Copy-Item -LiteralPath (Join-Path $test 'Export-CueMintaClip.ps1'),(Join-Path $test 'Encoders.ps1') -Destination $fallback
Add-Content -LiteralPath (Join-Path $fallback 'Encoders.ps1') -Value @(
    'function Get-CueMintaEncoderCandidates { ''Nvidia'',''Cpu'' }',
    'function Test-CueMintaEncoder { $true }',
    'function Get-CueMintaEncoderOptions([string]$Encoder) {',
    '    if ($Encoder -eq ''Nvidia'') { ''-c:v'',''qa_unavailable_encoder'' }',
    '    else { ''-c:v'',''libx264'',''-preset'',''ultrafast'' }',
    '}'
)
$renderArgs=@{InputFile=$fixture;OutputFile=(Join-Path $test 'fallback.mp4');StartSeconds=1;DurationSeconds=1;Facecam=@(0,0,2,2);Gameplay=@(0,0,640,360);Layout='game';OutputWidth=360;OutputHeight=640;ToolsDirectory=$ToolsDirectory}
$testExporter=Join-Path $fallback 'Export-CueMintaClip.ps1'
$rendered=& $testExporter @renderArgs -Encoder Automatic -WarningAction SilentlyContinue
if ($rendered -notcontains 'Encoder: Cpu') { throw 'A failed hardware encode did not retry on CPU.' }
$resolved=& $ffprobe -v error -select_streams 'V:0' -show_entries 'stream=width,height' -of json $renderArgs.OutputFile | ConvertFrom-Json
if ($resolved.streams[0].width -ne 360 -or $resolved.streams[0].height -ne 640) { throw 'CPU recovery changed the requested output dimensions.' }
$renderArgs.OutputFile=Join-Path $test 'unsupported-manual.mp4'
$failedAsRequested=$false
try { & $testExporter @renderArgs -Encoder Nvidia | Out-Null }
catch { $failedAsRequested=$_.Exception.Message -match 'Select Automatic or CPU' }
if (!$failedAsRequested -or (Test-Path -LiteralPath $renderArgs.OutputFile)) { throw 'A manual encoder choice silently fell back.' }
'PASS hardware encode failure, CPU recovery and strict manual mode'


foreach($layout in 'top','bottom','floating','split','game','original','blur','reaction','side','dual'){
  $dest=Join-Path $test "layout-$layout.mp4"
  $mode=if($layout -in 'floating','split','top','bottom'){'fill'}else{'fit'}
  $arguments=@{InputFile=$fixture;OutputFile=$dest;StartSeconds=1;DurationSeconds=2;Facecam=@(480,0,160,90);Gameplay=@(0,180,640,180);Facecam2=@(0,0,160,90);Layout=$layout;Framing=$mode;OutputWidth=360;OutputHeight=640;Encoder='Cpu';ToolsDirectory=$ToolsDirectory;ReportProgress=$true}
  $log=& (Join-Path $test 'Export-CueMintaClip.ps1') @arguments 2>$null
  $info=& $ffprobe -v error -select_streams v:0 -show_entries 'stream=width,height:format=duration' -of json $dest | ConvertFrom-Json
  if(($log -join ' ') -notmatch 'out_time_us=' -or $info.streams[0].width -ne 360 -or $info.streams[0].height -ne 640 -or [Math]::Abs([double]$info.format.duration-2) -gt .03){throw "Layout failed: $layout"}
  if($layout -in 'top','bottom'){
      $sample=Join-Path $test "$layout.rgb"
      $y=if($layout -eq 'top'){80}else{560}
      & $ffmpeg -v error -i $dest -frames:v 1 -vf "format=rgb24,crop=1:1:180:$y" -f rawvideo $sample
      $pixel=[IO.File]::ReadAllBytes($sample)
      if($pixel[0] -lt 200 -or $pixel[2] -gt 30){throw "The preview facecam area does not match the $layout export."}
  }
  "PASS $layout CPU layout"
}
foreach($mode in 'instant','audio'){
    $extension=if($mode -eq 'audio'){'m4a'}else{'mp4'}
    $dest=Join-Path $test "$mode.$extension"
    $log=& (Join-Path $test 'Export-CueMintaClip.ps1') -InputFile $fixture -OutputFile $dest -Mode $mode -StartSeconds 3 -DurationSeconds 2 -Facecam 0,0,2,2 -Gameplay 0,0,640,360 -ToolsDirectory $ToolsDirectory 2>$null
    $info=& $ffprobe -v error -show_entries 'stream=codec_type,codec_name:format=duration' -of json $dest | ConvertFrom-Json
    if($mode -eq 'instant' -and (($log -join ' ') -notmatch 'ActualStart: 2(\.\d+)?\s' -or [math]::Abs([double]$info.format.duration-3) -gt .2)){throw 'Instant Cut keyframe duration was unexpected.'}
    if($mode -eq 'instant' -and @($info.streams | Where-Object codec_type -eq 'audio').Count -ne 2){throw 'Instant Cut lost an audio track.'}
    if($mode -eq 'audio' -and ($info.streams.Count -ne 1 -or $info.streams[0].codec_name -ne 'aac')){throw 'Audio-only export was invalid.'}
    "PASS $mode output"
}
$previousTools=$env:CUEMINTA_FFMPEG_DIR
try {
    $env:CUEMINTA_FFMPEG_DIR=$ToolsDirectory
    $app=Start-Process -FilePath $exe -ArgumentList ('"'+$fixture+'"') -PassThru
} finally { $env:CUEMINTA_FFMPEG_DIR=$previousTools }
try {
    for($i=0;$i -lt 390 -and -not (Test-Path -LiteralPath $env:CUEMINTA_TEST_RESULT);$i++){Start-Sleep -Milliseconds 230}
    if(-not (Test-Path -LiteralPath $env:CUEMINTA_TEST_RESULT)){throw "No response from desktop script. Test folder: $test"}
    $result=Get-Content -Raw -LiteralPath $env:CUEMINTA_TEST_RESULT
    $result
    if(($result | ConvertFrom-Json).error){throw "Desktop checks failed. Test folder: $test"}
    if(Test-Path (Join-Path $test 'smoke-export-cancel.mp4')){throw 'Cancellation left an output file.'}
    if(Get-ChildItem -LiteralPath $test -Filter '.cueminta-*.mp4'){throw 'Cancellation left a partial file.'}
    $actual=& $ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of json $smokeOutput | ConvertFrom-Json
    if($actual.streams[0].width -ne 640 -or $actual.streams[0].height -ne 360){throw 'Landscape export dimensions did not match the selected output ratio.'}
    if(-not (Test-Path -LiteralPath (Join-Path $test 'smoke-export.png'))){throw 'Frame export was missing.'}
    $custom=Join-Path $test 'custom-template.mp4'
    if(-not (Test-Path -LiteralPath $custom)){throw 'Custom template output was missing.'}
    $pixelFile=Join-Path $test 'custom.rgb'
    & $ffmpeg -v error -i $custom -frames:v 1 -vf 'format=rgb24,crop=1:1:180:320' -f rawvideo $pixelFile
    $pixel=[IO.File]::ReadAllBytes($pixelFile)
    if($pixel[0] -lt 200 -or $pixel[2] -gt 30){throw 'The custom template facecam did not render into its selected box.'}
    "PASS custom template geometry and responsive editor. Screenshot directory: $test"
    if($result -notmatch '"export":"Completed"' -or $result -notmatch '"gallery":6'){throw 'Desktop smoke test did not pass.'}
} finally {
    if(-not $app.HasExited){$app.CloseMainWindow()|Out-Null}
    $env:WEBVIEW2_USER_DATA_FOLDER=$oldProfile
    $env:CUEMINTA_TEST_RESULT=$oldResult
}
