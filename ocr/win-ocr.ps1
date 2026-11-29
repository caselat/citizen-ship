# Reads text from an image with the text recognition built into Windows 10/11
# and prints JSON: [{ text, x, y, w, h }] with positions 0..1 from the top-left.
# Must run in Windows PowerShell 5.1 (powershell.exe), not PowerShell 7.
# Run on a real Windows PC on 28 Nov 2026 (the version that read the picture as it was).
param([Parameter(Mandatory = $true)][string]$Path)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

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

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) { throw 'No Windows text recognition language is installed.' }

# Read at twice the size: on a real contract screen (28 Nov 2026) that read every objective and every
# "Levski" right, where the picture as it was dropped a load and misread names. Kept within the largest
# picture Windows will read. Positions are fractions of the picture, so they come out the same.
$readPath = $Path
try {
    Add-Type -AssemblyName System.Drawing
    $source = [System.Drawing.Bitmap]::FromFile($Path)
    $max = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension
    $scale = [Math]::Min(2.0, $max / [double][Math]::Max($source.Width, $source.Height))
    if ($scale -gt 1.0) {
        $w = [int]($source.Width * $scale); $h = [int]($source.Height * $scale)
        $big = New-Object System.Drawing.Bitmap $w, $h
        $g = [System.Drawing.Graphics]::FromImage($big)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.DrawImage($source, 0, 0, $w, $h)
        $g.Dispose()
        $readPath = [System.IO.Path]::Combine([System.IO.Path]::GetDirectoryName($Path), 'screenshot-2x.png')
        $big.Save($readPath, [System.Drawing.Imaging.ImageFormat]::Png)
        $big.Dispose()
    }
    $source.Dispose()
} catch {
    $readPath = $Path # the picture as it is still reads, only less well
}

$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($readPath)) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])

$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])

$width = [double]$bitmap.PixelWidth
$height = [double]$bitmap.PixelHeight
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
    $lines += [pscustomobject]@{
        text = $line.Text
        x    = $left / $width
        y    = $top / $height
        w    = ($right - $left) / $width
        h    = ($bottom - $top) / $height
    }
}

ConvertTo-Json -Compress -InputObject @($lines)
