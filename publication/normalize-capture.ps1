$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$file = Join-Path $PSScriptRoot 'dashboard.jpg'
$source = [System.Drawing.Image]::FromFile($file)
if ($source.Width -eq 1920 -and $source.Height -eq 1080) { $source.Dispose(); return }
$output = [System.Drawing.Bitmap]::new(1920, 1080)
$graphics = [System.Drawing.Graphics]::FromImage($output)
$graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$graphics.DrawImage($source, 0, 0, 1920, 1080)
$graphics.Dispose()
$source.Dispose()
$encoder = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$parameters = [System.Drawing.Imaging.EncoderParameters]::new(1)
$parameters.Param[0] = [System.Drawing.Imaging.EncoderParameter]::new([System.Drawing.Imaging.Encoder]::Quality, [long]95)
$temporary = Join-Path $PSScriptRoot 'dashboard-resized.jpg'
$output.Save($temporary, $encoder, $parameters)
$parameters.Dispose()
$output.Dispose()
Move-Item -LiteralPath $temporary -Destination $file -Force
