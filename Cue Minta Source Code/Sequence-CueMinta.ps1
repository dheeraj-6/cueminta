function Get-CueMintaSequenceGraph([string]$Manifest,[string]$Destination) {
    $entries = (Get-Content -Raw -LiteralPath $Manifest -Encoding UTF8 | ConvertFrom-Json)
    if (!$entries.Count -or $entries.Count -gt 40) { throw 'A sequence needs between 1 and 40 segments.' }
    $inputs = New-Object 'System.Collections.Generic.List[string]'
    $filters = New-Object 'System.Collections.Generic.List[string]'
    $labels = New-Object 'System.Collections.Generic.List[string]'
    for ($index=0; $index -lt $entries.Count; $index++) {
        $part = $entries[$index]
        if ($part.duration -lt .04 -or [string]::IsNullOrWhiteSpace($part.path)) { throw 'A sequence segment has an invalid range.' }
        $arguments = @{
            InputFile=$part.path; OutputFile=$Destination; StartSeconds=[double]$part.start; DurationSeconds=[double]$part.duration
            Facecam=[int[]]$part.face; Gameplay=[int[]]$part.game; Layout=$part.layout; Framing=$part.framing; Rotation=[int]$part.rotation
            FaceSize=[int]$part.faceSize; FaceX=[int]$part.faceX; FaceY=[int]$part.faceY; Mirror=[bool]$part.mirror
            OutputWidth=$requestedWidth; OutputHeight=$requestedHeight; ToolsDirectory=$ToolsDirectory; DescribeGraph=$true
        }
        if ($part.template) {
            $arguments.TemplateGame=[int[]]$part.template.game
            if ($part.template.face) { $arguments.TemplateFace=[int[]]$part.template.face }
        }
        $description = & $exporter @arguments
        $from = Format-Seconds $part.start
        $length = Format-Seconds $part.duration
        $inputs.AddRange([string[]]@('-ss',$from,'-t',$length,'-threads','1','-i',[IO.Path]::GetFullPath($part.path)))
        $layoutGraph = [regex]::Replace($description.Graph,'\[([A-Za-z]+)\]',('[s'+$index+'_$1]'))
        $layoutGraph = $layoutGraph.Replace('[0:V:0]',"[$($index):V:0]")
        $filters.Add($layoutGraph)
        $filters.Add("[s$($index)_out]fps=$sequenceRate,setpts=PTS-STARTPTS,setsar=1[v$index]")
        if ($description.Audio) {
            $filters.Add("[$($index):a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=$length,atrim=duration=$length,asetpts=PTS-STARTPTS[a$index]")
        } else {
            $filters.Add("anullsrc=r=48000:cl=stereo,atrim=duration=$length,asetpts=PTS-STARTPTS[a$index]")
        }
        $labels.Add("[v$index][a$index]")
    }
    $filters.Add(($labels -join '')+"concat=n=$($entries.Count):v=1:a=1[out][joinedAudio]")
    return [pscustomobject]@{ Inputs=$inputs.ToArray(); Graph=$filters -join ';' }
}
