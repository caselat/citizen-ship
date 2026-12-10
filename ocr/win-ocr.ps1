# Reads text from an image with the text recognition built into Windows 10/11
# and prints JSON: [{ text, x, y, w, h }] with positions 0..1 from the top-left.
# Must run in Windows PowerShell 5.1 (powershell.exe), not PowerShell 7.
# Run on a real Windows PC on 28 and 29 Nov 2026.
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
$max = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension

# Reads one picture file. Lines come back with positions as fractions of that picture.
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

$temp = [System.IO.Path]::GetTempPath()
$source = $null
try {
    Add-Type -AssemblyName System.Drawing
    $source = [System.Drawing.Bitmap]::FromFile($Path)
} catch {
    $source = $null
}

# Small pictures are enlarged before reading. A 1680 x 1050 contract screen (28 Nov 2026) dropped a load
# and misread names as it was, and read every line right at twice the size. A 3826 x 2160 capture
# (29 Nov 2026) read the same as it was and at twice the size, and enlarging it made each read take
# about 5 s instead of under 1 s. So a picture is enlarged only up to about 2100 pixels tall, at most
# twice, and kept within the largest picture Windows will read. Positions are fractions of the
# picture, so they come out the same.
$readPath = $Path
if ($null -ne $source) {
    try {
        $scale = [Math]::Min([Math]::Min(2.0, 2100.0 / [double]$source.Height), $max / [double][Math]::Max($source.Width, $source.Height))
        if ($scale -gt 1.1) {
            $w = [int]($source.Width * $scale); $h = [int]($source.Height * $scale)
            $big = New-Object System.Drawing.Bitmap $w, $h
            $g = [System.Drawing.Graphics]::FromImage($big)
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $g.DrawImage($source, 0, 0, $w, $h)
            $g.Dispose()
            $readPath = Join-Path $temp 'citizen-ship-screenshot-2x.png'
            $big.Save($readPath, [System.Drawing.Imaging.ImageFormat]::Png)
            $big.Dispose()
        }
    } catch {
        $readPath = $Path # the picture as it is still reads, only less well
    }
}

$lines = Read-Picture $readPath

# Draws part of the screenshot, scaled, onto a margin of its own background colour.
# $invert: grey, dark text on light.
function Make-Piece([int]$sx, [int]$sy, [int]$sw, [int]$sh, [double]$scale, [bool]$invert, [int]$margin) {
    $dw = [int]($sw * $scale); $dh = [int]($sh * $scale)
    $bmp = New-Object System.Drawing.Bitmap ($dw + 2 * $margin), ($dh + 2 * $margin)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $corner = $source.GetPixel($sx, $sy)
    $attributes = New-Object System.Drawing.Imaging.ImageAttributes
    if ($invert) {
        $grey = [int](255 - (0.299 * $corner.R + 0.587 * $corner.G + 0.114 * $corner.B))
        $g.Clear([System.Drawing.Color]::FromArgb($grey, $grey, $grey))
        $m = New-Object System.Drawing.Imaging.ColorMatrix
        $m.Matrix00 = -0.299; $m.Matrix01 = -0.299; $m.Matrix02 = -0.299
        $m.Matrix10 = -0.587; $m.Matrix11 = -0.587; $m.Matrix12 = -0.587
        $m.Matrix20 = -0.114; $m.Matrix21 = -0.114; $m.Matrix22 = -0.114
        $m.Matrix33 = 1; $m.Matrix40 = 1; $m.Matrix41 = 1; $m.Matrix42 = 1; $m.Matrix44 = 1
        $attributes.SetColorMatrix($m)
    } else {
        $g.Clear($corner)
    }
    $g.DrawImage($source, (New-Object System.Drawing.Rectangle $margin, $margin, $dw, $dh), $sx, $sy, $sw, $sh, [System.Drawing.GraphicsUnit]::Pixel, $attributes)
    $g.Dispose()
    $file = Join-Path $temp 'citizen-ship-reward.png'
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    return $file
}

# The reward figure ("¤ 194,500") is often missed in the whole-screen read, even when the
# "Reward" label beside it is read. Tested on two real contracts (28 Nov 2026): a close-up of
# that row read each figure, but not the same close-up for both. So the close-ups are tried in
# turn, and the first figure found is added as a line on the reward row for the parser.
try {
    $label = $lines | Where-Object { $_.text -match '^\W*reward\W*$' } | Select-Object -First 1
    if ($null -ne $source -and $null -ne $label) {
        $mid = $label.y + $label.h / 2
        $found = @($lines | Where-Object { $_.x -gt ($label.x + $label.w) -and [Math]::Abs(($_.y + $_.h / 2) - $mid) -lt [Math]::Max($label.h * 0.9, 0.008) -and $_.text -match '\d' })
        if ($found.Count -eq 0) {
            $W = $source.Width; $H = $source.Height
            $lh = $label.h * $H
            $labelRight = ($label.x + $label.w) * $W
            # The row runs to the right edge of the figures below it (Contract Deadline,
            # Contracted By), which line up with the reward.
            $below = @($lines | Where-Object { ($_.x * $W) -gt ($labelRight + 0.03 * $W) -and $_.y -gt ($label.y - $label.h) -and $_.y -lt ($label.y + 5 * $label.h) })
            $edge = if ($below.Count -gt 0) { ($below | ForEach-Object { ($_.x + $_.w) * $W } | Measure-Object -Maximum).Maximum } else { $W }
            $x0 = [int]($labelRight + $lh); $x1 = [int][Math]::Min($W, $edge + $lh)
            $y0 = [int][Math]::Max(0, $label.y * $H - 0.6 * $lh); $y1 = [int][Math]::Min($H, $label.y * $H + 1.6 * $lh)

            # The currency sign: bright columns grouped into shapes; a narrow first shape
            # followed by more is the sign, and the figure starts at the next shape.
            $ink = @()
            for ($x = $x0; $x -lt $x1; $x++) {
                $lit = $false
                for ($y = $y0; $y -lt $y1; $y++) {
                    $p = $source.GetPixel($x, $y)
                    if ([Math]::Max($p.R, [Math]::Max($p.G, $p.B)) -gt 150) { $lit = $true; break }
                }
                $ink += $lit
            }
            $groups = New-Object System.Collections.ArrayList
            $start = -1
            for ($i = 0; $i -le $ink.Count; $i++) {
                $on = ($i -lt $ink.Count) -and $ink[$i]
                if ($on -and $start -lt 0) { $start = $i }
                if (-not $on -and $start -ge 0) {
                    if ($groups.Count -gt 0 -and ($start - $groups[$groups.Count - 1][1]) -lt (0.35 * $lh)) { $groups[$groups.Count - 1][1] = $i }
                    else { [void]$groups.Add(@($start, $i)) }
                    $start = -1
                }
            }
            $cut = 0
            if ($groups.Count -ge 2 -and ($groups[0][1] - $groups[0][0]) -lt (1.6 * $lh)) { $cut = [int][Math]::Max(0, $groups[1][0] - 0.3 * $lh) }

            $rw = $x1 - $x0; $rh = $y1 - $y0; $fx = $x0 + $cut; $fw = $rw - $cut
            $tries = @(
                @($x0, $rw, 4, $false), @($fx, $fw, 4, $false),
                @($x0, $rw, 2, $false), @($fx, $fw, 2, $false),
                @($x0, $rw, 4, $true),  @($fx, $fw, 4, $true)
            )
            foreach ($t in $tries) {
                if ($t[1] -le 0) { continue }
                $piece = Make-Piece $t[0] $y0 $t[1] $rh $t[2] $t[3] ([int]($t[2] * $lh))
                $text = ((Read-Picture $piece) | ForEach-Object { $_.text }) -join ' '
                $m = [regex]::Match($text, '\d{1,3}(?:[.,]\d{3})+|\d{4,}')
                if ($m.Success) {
                    $lines += [pscustomobject]@{ text = $m.Value; x = $x0 / $W; y = $label.y; w = $rw / $W; h = $label.h }
                    break
                }
            }
        }
    }
} catch {
    # The close-up is extra. If it fails, the reward is asked for, as before.
}

if ($null -ne $source) { $source.Dispose() }
ConvertTo-Json -Compress -InputObject @($lines)
