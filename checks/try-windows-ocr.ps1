# A one-off test on a Windows PC: reads one contract screenshot three ways with the text
# recognition built into Windows, so we can see which preparation of the picture reads best.
#   1. the screenshot as it is (what the app does now)
#   2. the screenshot enlarged to twice its size
#   3. enlarged, turned grey, and flipped to dark text on a light background
# Writes each result to the folder "ocr-trial" in the project, and prints the text it read.
#
# Use: copy a contract screenshot (Win+Shift+S), then in the project folder run
#   powershell -ExecutionPolicy Bypass -File checks\try-windows-ocr.ps1
# or give a file:  ... -File checks\try-windows-ocr.ps1 -Path C:\path\to\screenshot.png
# Must run in Windows PowerShell 5.1 (powershell.exe), not PowerShell 7.
param([string]$Path = '')

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]

$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await($operation, [Type]$resultType) {
    $task = $asTask.MakeGenericMethod($resultType).Invoke($null, @($operation))
    $task.Wait(-1) | Out-Null
    $task.Result
}

$out = Join-Path (Split-Path $PSScriptRoot -Parent) 'ocr-trial'
New-Item -ItemType Directory -Force -Path $out | Out-Null

# The picture: from the file given, or from the clipboard.
if ($Path) {
    $source = [System.Drawing.Bitmap]::FromFile((Resolve-Path $Path))
} else {
    $source = Get-Clipboard -Format Image
    if ($null -eq $source) { throw 'No picture on the clipboard. Take a screenshot with Win+Shift+S first.' }
}
$source.Save((Join-Path $out 'screenshot.png'), [System.Drawing.Imaging.ImageFormat]::Png)

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) { throw 'No Windows text recognition language is installed.' }
$max = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension
Write-Host ("Picture " + $source.Width + " x " + $source.Height + ". Largest side Windows will read: " + $max + ". Language: " + $engine.RecognizerLanguage.LanguageTag)

# A resized copy, kept inside the largest size Windows reads. $invert: grey, dark text on light.
function Prepare([double]$scale, [bool]$invert, [string]$name) {
    $limit = [Math]::Min($scale, $max / [double][Math]::Max($source.Width, $source.Height))
    $w = [int]($source.Width * $limit); $h = [int]($source.Height * $limit)
    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $attributes = New-Object System.Drawing.Imaging.ImageAttributes
    if ($invert) {
        $m = New-Object System.Drawing.Imaging.ColorMatrix
        $m.Matrix00 = -0.299; $m.Matrix01 = -0.299; $m.Matrix02 = -0.299
        $m.Matrix10 = -0.587; $m.Matrix11 = -0.587; $m.Matrix12 = -0.587
        $m.Matrix20 = -0.114; $m.Matrix21 = -0.114; $m.Matrix22 = -0.114
        $m.Matrix33 = 1; $m.Matrix40 = 1; $m.Matrix41 = 1; $m.Matrix42 = 1; $m.Matrix44 = 1
        $attributes.SetColorMatrix($m)
    }
    $g.DrawImage($source, (New-Object System.Drawing.Rectangle 0, 0, $w, $h), 0, 0, $source.Width, $source.Height, [System.Drawing.GraphicsUnit]::Pixel, $attributes)
    $g.Dispose()
    $file = Join-Path $out ($name + '.png')
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    return $file
}

function Read-Picture([string]$file) {
    $f = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($file)) ([Windows.Storage.StorageFile])
    $stream = Await ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $width = [double]$bitmap.PixelWidth; $height = [double]$bitmap.PixelHeight
    $lines = @()
    foreach ($line in $result.Lines) {
        $left = [double]::MaxValue; $top = [double]::MaxValue; $right = 0.0; $bottom = 0.0
        foreach ($word in $line.Words) {
            $r = $word.BoundingRect
            if ($r.X -lt $left) { $left = $r.X }
            if ($r.Y -lt $top) { $top = $r.Y }
            if (($r.X + $r.Width) -gt $right) { $right = $r.X + $r.Width }
            if (($r.Y + $r.Height) -gt $bottom) { $bottom = $r.Y + $r.Height }
        }
        $lines += [pscustomobject]@{ text = $line.Text; x = $left / $width; y = $top / $height; w = ($right - $left) / $width; h = ($bottom - $top) / $height }
    }
    $stream.Dispose()
    return ,$lines
}

$trials = @(
    @{ name = '1-as-is';            file = (Join-Path $out 'screenshot.png') },
    @{ name = '2-twice-the-size';   file = (Prepare 2 $false '2-twice-the-size') },
    @{ name = '3-twice-grey-flipped'; file = (Prepare 2 $true '3-twice-grey-flipped') }
)
foreach ($t in $trials) {
    $started = Get-Date
    $lines = Read-Picture $t.file
    $seconds = [Math]::Round(((Get-Date) - $started).TotalSeconds, 1)
    $json = ConvertTo-Json -Compress -Depth 4 -InputObject ([pscustomobject]@{ source = $t.name; engine = 'Windows text recognition'; seconds = $seconds; lines = @($lines) })
    [System.IO.File]::WriteAllText((Join-Path $out ($t.name + '.json')), $json, (New-Object System.Text.UTF8Encoding $false))
    Write-Host ''
    Write-Host ('==== ' + $t.name + ' (' + $lines.Count + ' lines, ' + $seconds + ' s) ====')
    foreach ($l in $lines) { Write-Host $l.text }
}
Write-Host ''
Write-Host ('Saved in ' + $out + '. Send the three .json files from there.')
