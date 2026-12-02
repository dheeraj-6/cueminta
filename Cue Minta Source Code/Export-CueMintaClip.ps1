[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$InputFile,
    [Parameter(Mandatory)][string]$OutputFile,
    [ValidateRange(0, 2147483647)][double]$StartSeconds = 0,
    [ValidateRange(0.001, 2147483647)][double]$DurationSeconds = 60,
    [Parameter(Mandatory)][int[]]$Facecam,
    [Parameter(Mandatory)][int[]]$Gameplay,
    [ValidateSet('Automatic', 'Nvidia', 'Amd', 'Intel', 'Cpu')][string]$Encoder = 'Automatic',
    [ValidateSet('top','bottom','floating','split','game','original','side','reaction','dual','blur','custom')][string]$Layout = 'top',
    [int[]]$Facecam2 = @(0,0,2,2),
    [int[]]$TemplateGame,
    [int[]]$TemplateFace,
    [ValidateRange(20,65)][int]$FaceSize = 32,
    [ValidateRange(0,100)][int]$FaceX = 100,
    [ValidateRange(0,100)][int]$FaceY = 100,
    [ValidateSet(0,90,180,270)][int]$Rotation = 0,
    [switch]$Mirror,
    [ValidateSet('fit','fill')][string]$Framing = 'fit',
    [ValidateRange(144,4096)][int]$OutputWidth = 1080,
    [ValidateRange(144,4096)][int]$OutputHeight = 1920,
    [ValidateSet('render','instant','audio')][string]$Mode = 'render',
    [ValidateRange(0,64)][int]$Threads = 0,
    [guid]$JobId = [guid]::NewGuid(),
    [switch]$ReportProgress,
    [string]$ToolsDirectory,
    [string]$EncoderCacheDirectory,
    [string]$SequenceManifest,
    [switch]$DescribeGraph
)

$ErrorActionPreference = 'Stop'
$culture = [Globalization.CultureInfo]::InvariantCulture
$source = Get-Item -LiteralPath $InputFile
if ($source.PSIsContainer) { throw 'Select a video file.' }

$destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputFile)
$extension = if ($Mode -eq 'audio') { '.m4a' } else { '.mp4' }
if ([IO.Path]::GetExtension($destination) -ne $extension) { throw "Output must use the $extension extension." }
if (Test-Path -LiteralPath $destination) { throw "Output already exists: $destination" }
$directory = [IO.Path]::GetDirectoryName($destination)
if (-not [IO.Directory]::Exists($directory)) { throw "Output folder does not exist: $directory" }

function Find-Tool([string]$Name) {
    if ($ToolsDirectory) {
        return (Get-Item -LiteralPath (Join-Path $ToolsDirectory "$Name.exe")).FullName
    }
    return (Get-Command "$Name.exe" -CommandType Application).Source
}

$ffmpeg = Find-Tool ffmpeg
$ffprobe = Find-Tool ffprobe
$metadata = & $ffprobe -v error -select_streams 'V:0' -show_streams -show_format -of json $source.FullName
if ($LASTEXITCODE -ne 0) { throw 'FFprobe could not read the input video.' }
$probe = ($metadata -join [Environment]::NewLine) | ConvertFrom-Json
$video = $probe.streams | Select-Object -First 1
if (-not $video) { throw 'The input contains no video stream.' }

$width = [int]$video.width
$height = [int]$video.height
foreach ($sideData in $video.side_data_list) {
    if ([Math]::Abs([double]$sideData.rotation % 180) -eq 90) {
        $width, $height = $height, $width
        break
    }
}
$sourceDuration = 0.0
if ([double]::TryParse($probe.format.duration, [Globalization.NumberStyles]::Float, $culture, [ref]$sourceDuration) -and
    !$SequenceManifest -and $StartSeconds + $DurationSeconds -gt $sourceDuration+.001) {
    throw "Requested clip exceeds the source duration of $sourceDuration seconds."
}

$partial = Join-Path $directory ('.cueminta-' + $JobId.ToString('N') + $extension)
$progressOptions = if ($ReportProgress) { @('-progress','pipe:1','-nostats') } else { @() }

function Format-Seconds([double]$Time) { $Time.ToString('0.#########',$culture) }

function Assert-ValidOutput([string]$Stream) {
    $signature = & $ffprobe -v error -select_streams $Stream -show_entries stream=codec_type -of csv=p=0 $partial
    if ($LASTEXITCODE -ne 0 -or -not $signature) { throw 'The output could not be validated. No file was saved.' }
}

function Assert-ValidRenderedVideo {
    $description = & $ffprobe -v error -select_streams 'V:0' -show_entries stream=codec_name,width,height -of json $partial
    if ($LASTEXITCODE -ne 0) { throw 'The rendered video could not be validated.' }
    $rendered = (($description -join [Environment]::NewLine) | ConvertFrom-Json).streams | Select-Object -First 1
    if (!$rendered -or $rendered.codec_name -ne 'h264' -or $rendered.width -ne $requestedWidth -or $rendered.height -ne $requestedHeight) {
        throw 'The rendered video did not match the requested H.264 output.'
    }
}


function Write-DirectClip {
    $from = $StartSeconds
    $to = $StartSeconds + $DurationSeconds
    $audio = @(& $ffprobe -v error -select_streams 'a' -show_entries stream=codec_name -of csv=p=0 $source.FullName)
    if ($LASTEXITCODE) { throw 'The source audio could not be inspected.' }

    if ($Mode -eq 'instant') {
        if ($video.codec_name -notin 'h264','hevc','av1','vp9') { throw 'Instant Cut requires a video codec compatible with MP4.' }
        $unsupportedAudio = @($audio | Where-Object { $_ -notin 'aac','mp3','ac3','eac3','alac','opus' })
        if ($unsupportedAudio.Count) { throw "Instant Cut cannot copy these audio codecs to MP4: $($unsupportedAudio -join ', ')." }
        $origin = 0.0
        [void][double]::TryParse($probe.format.start_time,[Globalization.NumberStyles]::Float,$culture,[ref]$origin)
        if ($StartSeconds -gt 0) {
            $timestamp = $origin + $StartSeconds
            $interval = (Format-Seconds ([Math]::Max(0,$timestamp))) + '%+#128'
            $packets = & $ffprobe -v error -select_streams 'V:0' -read_intervals $interval -show_packets -show_entries 'packet=pts_time,flags' -of json $source.FullName
            if ($LASTEXITCODE) { throw 'Could not locate a keyframe for this range.' }
            $found = @((($packets -join [Environment]::NewLine) | ConvertFrom-Json).packets | ForEach-Object {
                $position = 0.0
                if ($_.flags -like '*K*' -and [double]::TryParse($_.pts_time,[Globalization.NumberStyles]::Float,$culture,[ref]$position) -and
                    $position -le $timestamp + .000001) { $position }
            } | Sort-Object -Descending)
            if (-not $found.Count) { throw 'A preceding keyframe could not be found. Use a regular export for this range.' }
            $from = [Math]::Max(0,$found[0]-$origin)
        }
        $codec = @('-map','0:V:0','-map','0:a?','-c','copy','-avoid_negative_ts','make_zero','-movflags','+faststart')
        $stream = 'V:0'
        $label = 'Instant Cut'
    } else {
        if (-not $audio) { throw 'This recording has no audio track.' }
        $codec = @('-map','0:a:0','-vn','-c:a','aac','-b:a','192k','-movflags','+faststart')
        $stream = 'a:0'
        $label = 'Audio only'
    }

    $arguments = $progressOptions + @('-hide_banner','-nostdin','-n','-ss',(Format-Seconds $StartSeconds),'-i',$source.FullName,'-t',(Format-Seconds $DurationSeconds)) + $codec + @($partial)
    try {
        $policy = $ErrorActionPreference
        try {
            $ErrorActionPreference = 'Continue'
            & $ffmpeg @arguments
            $status = $LASTEXITCODE
        } finally { $ErrorActionPreference = $policy }
        if ($status) { throw "$label failed. Try a regular video export if this source cannot be copied." }
        Assert-ValidOutput $stream
        if ($Mode -eq 'instant') {
            $copiedAudio = @(& $ffprobe -v error -select_streams 'a' -show_entries stream=codec_name -of csv=p=0 $partial)
            if ($LASTEXITCODE -ne 0 -or $copiedAudio.Count -ne $audio.Count) { throw 'Instant Cut could not preserve every audio track.' }
        }
        [IO.File]::Move($partial,$destination)
        Write-Output "Encoder: $label"
        Write-Output ('ActualStart: ' + (Format-Seconds $from))
        Write-Output $destination
    } finally {
        if ([IO.File]::Exists($partial)) { [IO.File]::Delete($partial) }
    }
}

if ($Mode -ne 'render') { Write-DirectClip; return }

if ($OutputWidth % 2 -or $OutputHeight % 2) { throw 'Output dimensions must be even.' }
function Even([double]$Value) { [int](2 * [Math]::Floor($Value / 2)) }

function New-RegionFilter([int[]]$Region, [string]$Name, [int]$TargetWidth, [int]$TargetHeight, [string]$Sizing = $Framing) {
    if ($Region.Count -ne 4) { throw "$Name requires x,y,width,height." }
    $x, $y, $w, $h = $Region
    if ($x -lt 0 -or $y -lt 0 -or $w -lt 2 -or $h -lt 2 -or
        [long]$x + $w -gt $width -or [long]$y + $h -gt $height) {
        throw "$Name must fit within the video frame ($width x $height)."
    }
    $crop = "crop=w=$($w):h=$($h):x=$($x):y=$($y):exact=1"
    if ($Sizing -eq 'fill') {
        return "$crop,scale=$($TargetWidth):$($TargetHeight):force_original_aspect_ratio=increase:force_divisible_by=2:reset_sar=1,crop=$($TargetWidth):$($TargetHeight),setsar=1"
    }
    return "$crop,scale=$($TargetWidth):$($TargetHeight):force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1,pad=$($TargetWidth):$($TargetHeight):(ow-iw)/2:(oh-ih)/2,setsar=1"
}

$requestedWidth,$requestedHeight = $OutputWidth,$OutputHeight
if ($Rotation -in 90,270) { $OutputWidth,$OutputHeight = $OutputHeight,$OutputWidth }

function Get-TemplateBox([int[]]$Box) {
    if ($Box.Count -ne 4 -or $Box[0] -lt 0 -or $Box[1] -lt 0 -or $Box[2] -lt 1 -or $Box[3] -lt 1 -or
        [long]$Box[0] + $Box[2] -gt 10000 -or [long]$Box[1] + $Box[3] -gt 10000) {
        throw 'The template box must fit the output canvas.'
    }
    $x = [Math]::Min($OutputWidth - 2, (Even ($OutputWidth * $Box[0] / 10000)))
    $y = [Math]::Min($OutputHeight - 2, (Even ($OutputHeight * $Box[1] / 10000)))
    $w = [Math]::Max(2, [Math]::Min($OutputWidth - $x, (Even ($OutputWidth * $Box[2] / 10000))))
    $h = [Math]::Max(2, [Math]::Min($OutputHeight - $y, (Even ($OutputHeight * $Box[3] / 10000))))
    return @($x,$y,$w,$h)
}

if ($Layout -eq 'custom') {
    $gx,$gy,$gw,$gh = Get-TemplateBox $TemplateGame
    $background = "crop=2:2,scale=$($OutputWidth):$($OutputHeight),setsar=1,drawbox=c=black:t=fill"
    $gameFilter = New-RegionFilter $Gameplay 'Gameplay' $gw $gh
    $gameOverlay = "overlay=$($gx):$($gy):shortest=1"
    if ($TemplateFace.Count) {
        $fx,$fy,$fw,$fh = Get-TemplateBox $TemplateFace
        $faceFilter = New-RegionFilter $Facecam 'Facecam' $fw $fh
        $graph = "[0:V:0]split=3[a][b][c];[a]$background[bg];[b]$gameFilter[game];[c]$faceFilter[face];[bg][game]$gameOverlay[base];[base][face]overlay=$($fx):$($fy):shortest=1,format=yuv420p[out]"
    } else {
        $graph = "[0:V:0]split=2[a][b];[a]$background[bg];[b]$gameFilter[game];[bg][game]$gameOverlay,format=yuv420p[out]"
    }
} elseif ($Layout -eq 'side') {
    $gameWidth = Even ($OutputWidth * 0.6)
    $faceFilter = New-RegionFilter $Facecam 'Facecam' ($OutputWidth - $gameWidth) $OutputHeight
    $gameFilter = New-RegionFilter $Gameplay 'Gameplay' $gameWidth $OutputHeight
    $graph = "[0:V:0]split=2[faceIn][gameIn];[faceIn]$faceFilter[face];[gameIn]$gameFilter[game];[game][face]hstack=inputs=2,format=yuv420p[out]"
} elseif ($Layout -eq 'dual') {
    $leftWidth = Even ($OutputWidth * .5)
    $topHeight = Even ($OutputHeight * .35)
    $faceFilter = New-RegionFilter $Facecam 'Facecam' $leftWidth $topHeight
    $secondFilter = New-RegionFilter $Facecam2 'Second facecam' ($OutputWidth-$leftWidth) $topHeight
    $gameFilter = New-RegionFilter $Gameplay 'Gameplay' $OutputWidth ($OutputHeight-$topHeight)
    $graph = "[0:V:0]split=3[a][b][c];[a]$faceFilter[first];[b]$secondFilter[second];[c]$gameFilter[game];[first][second]hstack=inputs=2[top];[top][game]vstack=inputs=2,format=yuv420p[out]"
} elseif ($Layout -eq 'blur') {
    $front = New-RegionFilter $Gameplay 'Gameplay' $OutputWidth $OutputHeight 'fit'
    $front = $front -replace ',pad=.*?,setsar=1$',',setsar=1'
    $back = New-RegionFilter $Gameplay 'Gameplay' $OutputWidth $OutputHeight 'fill'
    $graph = "[0:V:0]split=2[a][b];[a]$back,gblur=sigma=18[background];[b]$front[front];[background][front]overlay=(W-w)/2:(H-h)/2:shortest=1,format=yuv420p[out]"
} elseif ($Layout -in 'game','original') {
    $area = if ($Layout -eq 'original') { @(0,0,$width,$height) } else { $Gameplay }
    $filter = New-RegionFilter $area 'Video' $OutputWidth $OutputHeight
    $graph = "[0:V:0]$filter,format=yuv420p[out]"
} elseif ($Layout -eq 'floating') {
    $faceWidth = Even ($OutputWidth * $FaceSize / 100)
    $faceHeight = Even ($OutputHeight * $FaceSize / 160)
    $margin = Even ($OutputWidth * 0.035)
    $x = $margin + (Even (($OutputWidth - $faceWidth - 2*$margin) * $FaceX / 100))
    $y = $margin + (Even (($OutputHeight - $faceHeight - 2*$margin) * $FaceY / 100))
    $faceFilter = New-RegionFilter $Facecam 'Facecam' $faceWidth $faceHeight
    $gameFilter = New-RegionFilter $Gameplay 'Gameplay' $OutputWidth $OutputHeight
    $graph = "[0:V:0]split=2[faceIn][gameIn];[faceIn]$faceFilter[face];[gameIn]$gameFilter[game];[game][face]overlay=$($x):$($y):shortest=1,format=yuv420p[out]"
} else {
    $faceHeight = if ($Layout -eq 'split') { Even ($OutputHeight * 0.5) } elseif ($Layout -eq 'reaction') { Even ($OutputHeight * .7) } else { Even ($OutputHeight * .25) }
    $gameHeight = $OutputHeight - $faceHeight
    $faceFilter = New-RegionFilter $Facecam 'Facecam' $OutputWidth $faceHeight
    $gameFilter = New-RegionFilter $Gameplay 'Gameplay' $OutputWidth $gameHeight
    $order = if ($Layout -eq 'bottom') { '[game][face]' } else { '[face][game]' }
    $graph = "[0:V:0]split=2[faceIn][gameIn];[faceIn]$faceFilter[face];[gameIn]$gameFilter[game];$($order)vstack=inputs=2,format=yuv420p[out]"
}
$orientation = switch ($Rotation) {
    90 { 'transpose=clock,' }
    180 { 'hflip,vflip,' }
    270 { 'transpose=cclock,' }
    default { '' }
}
if ($Mirror) { $orientation += 'hflip,' }
if ($orientation) { $graph = $graph -replace ',format=yuv420p\[out\]$', (',' + $orientation + 'format=yuv420p[out]') }

if ($DescribeGraph) {
    $audio = & $ffprobe -v error -select_streams 'a:0' -show_entries stream=index -of csv=p=0 $source.FullName
    if ($LASTEXITCODE -ne 0) { throw 'The segment audio could not be inspected.' }
    return [pscustomobject]@{ Graph=$graph; Audio=[bool]$audio }
}
. (Join-Path $PSScriptRoot 'Encoders.ps1')
$inputOptions = @('-ss',(Format-Seconds $StartSeconds),'-i',$source.FullName,'-t',(Format-Seconds $DurationSeconds))
$graphOptions = @('-filter_complex',$graph)
$mapping = @('-map','[out]','-map','0:a:0?')
if ($SequenceManifest) {
    . (Join-Path $PSScriptRoot 'Sequence-CueMinta.ps1')
    $sequenceRate = Get-CueMintaProbeRate $video
    $exporter = $PSCommandPath
    $sequence = Get-CueMintaSequenceGraph $SequenceManifest $destination
    $filterFile = "$SequenceManifest.filter"
    [IO.File]::WriteAllText($filterFile,$sequence.Graph)
    $inputOptions = $sequence.Inputs
    $graphOptions = @('-/filter_complex',$filterFile)
    $mapping = @('-map','[out]','-map','[joinedAudio]')
}
$renderers = @($Encoder)
$selectedCache = ''
if ($Encoder -eq 'Automatic') {
    $frameRate = Get-CueMintaProbeRate $video
    $fingerprint = Get-CueMintaEncoderFingerprint $ffmpeg
    $selected = $null
    foreach ($candidate in (Get-CueMintaEncoderCandidates)) {
        $cachePath = Get-CueMintaEncoderCachePath $EncoderCacheDirectory $fingerprint $candidate $requestedWidth $requestedHeight $frameRate
        if (Get-CueMintaEncoderCheck $ffmpeg $candidate $requestedWidth $requestedHeight $frameRate $cachePath) {
            $selected = $candidate
            $selectedCache = $cachePath
            break
        }
    }
    if (-not $selected) { throw 'No compatible H.264 encoder passed the test for this output. Try CPU or review your graphics driver in Windows.' }
    $renderers = @($selected)
    if ($selected -ne 'Cpu') { $renderers += 'Cpu' }
}

$obsRunning = [bool](Get-Process -Name obs64,obs32 -ErrorAction SilentlyContinue)
$threadBudget = Get-CueMintaThreadBudget $Threads $obsRunning
$filterOptions = @('-filter_complex_threads', [string]$threadBudget)


foreach ($renderer in $renderers) {
    $codecOptions = Get-CueMintaEncoderOptions $renderer
    if ($threadBudget -and $renderer -eq 'Cpu') { $codecOptions += @('-threads:v', [string]$threadBudget) }

    $arguments = @('-hide_banner','-nostdin','-n') + $inputOptions + $filterOptions + $graphOptions + $mapping +
        @('-map_metadata','-1','-map_chapters','-1') + $codecOptions +
        @('-c:a','aac','-b:a','192k','-movflags','+faststart',$partial)
    if ($ReportProgress) { $arguments = @('-progress', 'pipe:1', '-nostats') + $arguments }
    try {
        $previousPolicy = $ErrorActionPreference
        $blockingFailure = $null
        $lastDiagnostic = $null
        try {
            $ErrorActionPreference = 'Continue'
            & $ffmpeg @arguments 2>&1 | ForEach-Object {
                if ($_ -is [System.Management.Automation.ErrorRecord]) {
                    $lastDiagnostic = $_.Exception.Message
                    if ($lastDiagnostic -match 'No space left on device|disk (is )?full|Access is denied|Permission denied|No such file or directory|Error opening input|Invalid data found when processing input|Error (while )?decoding|Immediate exit requested|received signal') {
                        $blockingFailure = $lastDiagnostic
                    }
                } else { $_ }
            }
            $encoderExitCode = $LASTEXITCODE
        } finally { $ErrorActionPreference = $previousPolicy }

        $validationFailure = $null
        if ($encoderExitCode -eq 0) {
            try { Assert-ValidRenderedVideo }
            catch { $validationFailure = $_.Exception.Message }
            if (!$validationFailure) {
                [IO.File]::Move($partial, $destination)
                Write-Output "Encoder: $renderer"
                Write-Output $destination
                return
            }
        }
        if ($blockingFailure) { throw $blockingFailure }
        if ($Encoder -ne 'Automatic' -or $renderer -eq 'Cpu') {
            $message = if ($validationFailure) { $validationFailure } else { "FFmpeg could not finish the export using $renderer." }
            if ($lastDiagnostic -and !$validationFailure) { $message += " $lastDiagnostic" }
            if ($Encoder -notin 'Automatic','Cpu') { $message += ' Select Automatic or CPU to try another encoder.' }
            throw $message
        }
        Set-CueMintaEncoderCheck $selectedCache $false
        Write-Warning "$renderer could not produce a valid export. Retrying on CPU."

    } finally {
        if ([IO.File]::Exists($partial)) { [IO.File]::Delete($partial) }
    }
}
