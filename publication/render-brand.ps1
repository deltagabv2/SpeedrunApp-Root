$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function New-BrandBitmap([int]$Width, [int]$Height) {
    $bitmap = [System.Drawing.Bitmap]::new($Width, $Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    return @($bitmap, $graphics)
}

function Draw-Lightning($Graphics, [float]$X, [float]$Y, [float]$Size) {
    $coordinates = @(@(15,2), @(6,13), @(11,13), @(9,22), @(19,10), @(14,10), @(17,2))
    $points = [System.Drawing.PointF[]]@($coordinates | ForEach-Object {
        [System.Drawing.PointF]::new(($X + $_[0] * $Size / 24), ($Y + $_[1] * $Size / 24))
    })
    $brush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
    $Graphics.FillPolygon($brush, $points, [System.Drawing.Drawing2D.FillMode]::Winding)
    $brush.Dispose()
}

function Draw-Background($Graphics, [int]$Width, [int]$Height) {
    $rect = [System.Drawing.Rectangle]::new(0, 0, $Width, $Height)
    $gradient = [System.Drawing.Drawing2D.LinearGradientBrush]::new($rect, [System.Drawing.Color]::FromArgb(13,19,37), [System.Drawing.Color]::FromArgb(37,76,151), 22.0)
    $Graphics.FillRectangle($gradient, $rect)
    $gradient.Dispose()
    $line = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(30,145,185,255), 2)
    for ($i = -$Height; $i -lt ($Width + $Height); $i += 45) {
        $Graphics.DrawLine($line, $i, $Height, ($i + $Height * 0.65), 0)
    }
    $line.Dispose()
}

$icon = New-BrandBitmap 512 512
Draw-Background $icon[1] 512 512
$circle = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(65,111,155,255))
$icon[1].FillEllipse($circle, 48, 48, 416, 416)
$circle.Dispose()
Draw-Lightning $icon[1] 48 48 416
$icon[0].Save((Join-Path $PSScriptRoot 'icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$icon[1].Dispose()
$icon[0].Dispose()

$banner = New-BrandBitmap 2400 500
Draw-Background $banner[1] 2400 500
$accent = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(110,111,155,255), 3)
$banner[1].DrawLine($accent, 0, 400, 720, 400)
$banner[1].DrawLine($accent, 1680, 100, 2400, 100)
$accent.Dispose()
$badge = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(75,111,155,255))
$banner[1].FillEllipse($badge, 865, 145, 210, 210)
$badge.Dispose()
Draw-Lightning $banner[1] 885 165 170
$white = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
$muted = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(193,212,255))
$titleFont = [System.Drawing.Font]::new('Segoe UI', 66, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
$subFont = [System.Drawing.Font]::new('Segoe UI', 29, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$banner[1].DrawString('SpeedrunApp', $titleFont, $white, 1100, 177)
$banner[1].DrawString('Speedrun tournaments', $subFont, $muted, 1105, 265)
$titleFont.Dispose()
$subFont.Dispose()
$white.Dispose()
$muted.Dispose()
$banner[0].Save((Join-Path $PSScriptRoot 'banner.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$banner[1].Dispose()
$banner[0].Dispose()
