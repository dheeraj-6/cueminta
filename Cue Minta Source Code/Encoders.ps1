function Get-CueMintaEncoderOptions([string]$Encoder) {
    switch ($Encoder) {
        Nvidia { '-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '21', '-b:v', '0' }
        Amd { '-c:v', 'h264_amf', '-b:v', '8M' }
        Intel { '-c:v', 'h264_qsv', '-pix_fmt', 'nv12', '-b:v', '8M' }
        Cpu { '-c:v', 'libx264', '-preset', 'fast', '-crf', '20' }
    }
}

function Get-CueMintaProbeRate($Video) {
    foreach ($rate in $Video.avg_frame_rate,$Video.r_frame_rate) {
        if ($rate -match '^([1-9]\d{0,8})/([1-9]\d{0,8})$') {
            $divisor = [int]$Matches[2]
            $dividend = [int]$Matches[1]
            $fps = $dividend / $divisor
            if ($fps -ge 1 -and $fps -le 240) {
                while ($divisor) { $dividend,$divisor = $divisor,($dividend % $divisor) }
                $parts = $rate.Split('/')
                return '{0}/{1}' -f ([int]$parts[0]/$dividend),([int]$parts[1]/$dividend)
            }
        }
    }
    '30/1'
}

function Test-CueMintaEncoder([string]$Ffmpeg, [string]$Encoder, [int]$Width=320, [int]$Height=240, [string]$Rate='24/1', [int]$TimeoutMilliseconds=6000) {
    if ($Width -lt 2 -or $Height -lt 2 -or $Rate -notmatch '^[1-9]\d{0,8}/[1-9]\d{0,8}$') { return $false }
    $options = Get-CueMintaEncoderOptions $Encoder
    if (!$options) { return $false }
    $extra = if ($Encoder -eq 'Cpu') { '-threads:v 2' } else { '' }
    $process = New-Object Diagnostics.Process
    try {
        $process.StartInfo.FileName = $Ffmpeg
        $process.StartInfo.Arguments = "-hide_banner -loglevel quiet -nostdin -f lavfi -i color=size=$($Width)x$($Height):rate=$Rate,format=yuv420p $($options -join ' ') $extra -frames:v 6 -f null NUL"
        $process.StartInfo.UseShellExecute = $false
        $process.StartInfo.CreateNoWindow = $true
        if (!$process.Start()) { return $false }
        if (!$process.WaitForExit($TimeoutMilliseconds)) {
            try { $process.Kill() } catch [InvalidOperationException] {}
            return $false
        }
        return $process.ExitCode -eq 0
    } catch {
        return $false
    } finally {
        $process.Dispose()
    }
}

function Get-CueMintaEncoderCandidates {
    'Nvidia', 'Amd', 'Intel', 'Cpu'
}

function Get-CueMintaEncoderFingerprint([string]$Ffmpeg) {
    $tool = Get-Item -LiteralPath $Ffmpeg
    $drivers = @(Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\*' -ErrorAction SilentlyContinue |
        Where-Object { $_.MatchingDeviceId -or $_.DriverVersion } | Sort-Object PSChildName | ForEach-Object {
            "$($_.MatchingDeviceId):$($_.DriverVersion):$($_.DriverDate):$($_.InfPath)"
        })
    if (!$drivers.Count) { return '' }
    (@('encoder-profile-v1',$tool.FullName,$tool.Length,$tool.LastWriteTimeUtc.Ticks) + $drivers) -join '|'
}

function Get-CueMintaEncoderCachePath([string]$Directory,[string]$Fingerprint,[string]$Encoder,[int]$Width,[int]$Height,[string]$Rate) {
    if (!$Directory -or !$Fingerprint) { return '' }
    $algorithm = [Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [Text.Encoding]::UTF8.GetBytes("$Fingerprint|$Encoder|$Width|$Height|$Rate")
        $key = [BitConverter]::ToString($algorithm.ComputeHash($bytes)).Replace('-','')
        Join-Path $Directory "$key.json"
    } finally { $algorithm.Dispose() }
}

function Set-CueMintaEncoderCheck([string]$Path,[bool]$Works) {
    if (!$Path) { return }
    $temp = "$Path.$([guid]::NewGuid().ToString('N')).tmp"
    try {
        [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($Path))
        [IO.File]::WriteAllText($temp,(@{ works=$Works } | ConvertTo-Json -Compress))
        if ([IO.File]::Exists($Path)) { [IO.File]::Replace($temp,$Path,[NullString]::Value) }
        else { [IO.File]::Move($temp,$Path) }
    } catch {
        # An unavailable optional cache must not block exports.
    } finally {
        try { [IO.File]::Delete($temp) } catch {}
    }
}

function Get-CueMintaEncoderCheck([string]$Ffmpeg,[string]$Encoder,[int]$Width,[int]$Height,[string]$Rate,[string]$CachePath) {
    if ($CachePath) {
        try {
            $age = [DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($CachePath)
            if ($age.TotalHours -ge 0 -and $age.TotalDays -lt 7) {
                $cached = [IO.File]::ReadAllText($CachePath) | ConvertFrom-Json
                if ($cached.works -is [bool] -and ($cached.works -or $age.TotalMinutes -lt 5)) { return $cached.works }
            }
        } catch {}
    }
    $works = Test-CueMintaEncoder $Ffmpeg $Encoder $Width $Height $Rate
    Set-CueMintaEncoderCheck $CachePath $works
    $works
}

function Get-CueMintaThreadBudget([int]$Requested,[bool]$ObsRunning) {
    if ($Requested) {
        if ($ObsRunning) { return [Math]::Min($Requested,2) }
        return $Requested
    }
    $suggested = [Math]::Max(1,[Math]::Min(4,[Math]::Floor([Environment]::ProcessorCount/2)))
    try {
        Add-Type -AssemblyName Microsoft.VisualBasic
        $memory = New-Object Microsoft.VisualBasic.Devices.ComputerInfo
        if ($memory.TotalPhysicalMemory -le 6GB -or $memory.AvailablePhysicalMemory -le 2GB) {
            $suggested = [Math]::Min($suggested,2)
        }
    } catch {
        $suggested = [Math]::Min($suggested,2)
    }
    if ($ObsRunning) { $suggested = [Math]::Min($suggested,2) }
    [int]$suggested
}
