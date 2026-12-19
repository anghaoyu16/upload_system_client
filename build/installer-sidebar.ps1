Add-Type -AssemblyName System.Drawing

# 从 package.json 读取版本号（显式 UTF-8，避免 PowerShell 5.1 默认 ANSI 解码中文乱码）
$pkgPath = Join-Path $PSScriptRoot "..\package.json"
$pkg = [System.IO.File]::ReadAllText($pkgPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$version = $pkg.version

$width = 164
$height = 276
$out = Join-Path $PSScriptRoot "installer-sidebar.bmp"

$bmp = New-Object System.Drawing.Bitmap($width, $height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias

# 品牌蓝渐变：右上 #3b82f6(59,130,246) -> 左下 #bdddff(189,221,255)
$pt1 = New-Object System.Drawing.Point(164, 0)
$pt2 = New-Object System.Drawing.Point(0, 276)
$brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($pt1, $pt2,
    [System.Drawing.Color]::FromArgb(59, 130, 246),
    [System.Drawing.Color]::FromArgb(189, 221, 255))
$g.FillRectangle($brush, 0, 0, $width, $height)

# 居中绘制应用图标
$iconPath = Join-Path $PSScriptRoot "..\icon.ico"
$iconBmp = $null
if (Test-Path $iconPath) {
    $icoBytes = [System.IO.File]::ReadAllBytes($iconPath)
    $cnt = [BitConverter]::ToUInt16($icoBytes, 4)
    for ($i = 0; $i -lt $cnt; $i++) {
        $off = 6 + $i * 16
        $w = $icoBytes[$off]; if ($w -eq 0) { $w = 256 }
        $h = $icoBytes[$off + 1]; if ($h -eq 0) { $h = 256 }
        $dataSize = [BitConverter]::ToUInt32($icoBytes, $off + 8)
        $dataOff = [BitConverter]::ToUInt32($icoBytes, $off + 12)
        $isPng = ($dataSize -ge 8) -and ($icoBytes[$dataOff] -eq 0x89) -and ($icoBytes[$dataOff + 1] -eq 0x50)
        if ($isPng) {
            $seg = $icoBytes[$dataOff..($dataOff + $dataSize - 1)]
            $ms = New-Object System.IO.MemoryStream(, $seg)
            $frame = [System.Drawing.Image]::FromStream($ms)
            if (($null -eq $iconBmp) -or ($w -le 128 -and $w -gt $iconBmp.Width)) {
                if ($null -ne $iconBmp) { $iconBmp.Dispose() }
                $iconBmp = $frame
            } else { $frame.Dispose() }
            $ms.Dispose()
        }
    }
    if ($null -eq $iconBmp) {
        $icon = New-Object System.Drawing.Icon($iconPath)
        $iconBmp = $icon.ToBitmap()
        $icon.Dispose()
    }
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($iconBmp, 34, 70, 96, 96)
    $iconBmp.Dispose()
}

# 底部标题文字：主标题 + 副标题，白色居中
$fmt = New-Object System.Drawing.StringFormat
$fmt.Alignment = [System.Drawing.StringAlignment]::Center
$fontTitle = New-Object System.Drawing.Font("Microsoft YaHei UI", 11, [System.Drawing.FontStyle]::Bold)
$fontSub = New-Object System.Drawing.Font("Microsoft YaHei UI", 9, [System.Drawing.FontStyle]::Regular)
$brushText = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
$rectTitle = New-Object System.Drawing.RectangleF(0, 172, 164, 24)
$rectSub = New-Object System.Drawing.RectangleF(0, 196, 164, 20)
# 中文文本用码点构造，脚本保持纯 ASCII，不受 .ps1 文件编码影响
$titleText = -join ([char]0x4F5C,[char]0x4E1A,[char]0x4E0A,[char]0x4F20,[char]0x7CFB,[char]0x7EDF)  # 作业上传系统
$subText = -join ([char]0x5B89,[char]0x88C5,[char]0x7A0B,[char]0x5E8F)  # 安装程序
$g.DrawString($titleText, $fontTitle, $brushText, $rectTitle, $fmt)
$g.DrawString("$subText v$version", $fontSub, $brushText, $rectSub, $fmt)
$fmt.Dispose()
$fontTitle.Dispose()
$fontSub.Dispose()
$brushText.Dispose()

$g.Dispose()
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Bmp)
$bmp.Dispose()
Write-Host "OK: $out"