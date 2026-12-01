$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$repo = Split-Path $PSScriptRoot -Parent
$source = Join-Path $repo 'src/anim/rive'
$art = Join-Path $repo 'public/choo-choo-pop-assets/art'
$atlasPath = Join-Path $art 'ui/railway-motion.png'
$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$scratch = Join-Path $tempRoot "railway-motion-$([guid]::NewGuid().ToString('N'))"
$frameSize = 72
$frameCount = 12
$artboards = 'Rail', 'Clue', 'Steam', 'Cheer'
$atlas = $null

try {
    New-Item -ItemType Directory -Path $scratch | Out-Null
    Copy-Item -LiteralPath (Join-Path $source 'rive.yaml') -Destination $scratch
    $markup = Get-Content -Raw -LiteralPath (Join-Path $source 'scene.rml')
    $assetRoot = [Security.SecurityElement]::Escape($art.Replace('\', '/') + '/')
    $markup = $markup.Replace('../../../public/choo-choo-pop-assets/art/', $assetRoot)
    $commands = foreach ($board in $artboards) {
        "artboard $board"
        for ($frame = 0; $frame -lt $frameCount; $frame++) {
            if ($frame -gt 0) { 'advance 2' }
            "screenshot $board-$frame.png"
        }
    }

    Push-Location -LiteralPath $scratch
    try {
        foreach ($matte in @('black', 'white')) {
            $captureMarkup = $markup
            if ($matte -eq 'white') {
                $captureMarkup = $markup.Replace('colorValue="FF000000" name="Capture matte"', 'colorValue="FFFFFFFF" name="Capture matte"')
            }
            [IO.File]::WriteAllText((Join-Path $scratch 'scene.rml'), $captureMarkup)
            $renderLog = @($commands | rive . --commands 2>&1)
            if ($LASTEXITCODE -or ($renderLog -match '^err ')) { throw ($renderLog -join [Environment]::NewLine) }
            foreach ($board in $artboards) {
                for ($frame = 0; $frame -lt $frameCount; $frame++) {
                    Move-Item -LiteralPath "$board-$frame.png" -Destination "$matte-$board-$frame.png"
                }
            }
        }

        # Rive captures an opaque canvas. Two mattes recover the transparent pixels.
        $atlas = [Drawing.Bitmap]::new($frameSize * $frameCount, $frameSize * $artboards.Length)
        for ($row = 0; $row -lt $artboards.Length; $row++) {
            for ($frame = 0; $frame -lt $frameCount; $frame++) {
                $board = $artboards[$row]
                $black = [Drawing.Bitmap]::new((Join-Path $scratch "black-$board-$frame.png"))
                $white = [Drawing.Bitmap]::new((Join-Path $scratch "white-$board-$frame.png"))
                try {
                    for ($y = 0; $y -lt $frameSize; $y++) {
                        for ($x = 0; $x -lt $frameSize; $x++) {
                            $dark = $black.GetPixel($x, $y)
                            $light = $white.GetPixel($x, $y)
                            $alpha = [int][Math]::Clamp(255 - (($light.R - $dark.R) + ($light.G - $dark.G) + ($light.B - $dark.B)) / 3, 0, 255)
                            if ($alpha -eq 0) { continue }
                            $red = [int][Math]::Min(255, $dark.R * 255 / $alpha)
                            $green = [int][Math]::Min(255, $dark.G * 255 / $alpha)
                            $blue = [int][Math]::Min(255, $dark.B * 255 / $alpha)
                            $atlas.SetPixel($frame * $frameSize + $x, $row * $frameSize + $y, [Drawing.Color]::FromArgb($alpha, $red, $green, $blue))
                        }
                    }
                } finally {
                    $black.Dispose()
                    $white.Dispose()
                }
            }
        }
        $atlas.Save($atlasPath, [Drawing.Imaging.ImageFormat]::Png)
    } finally {
        Pop-Location
    }
} finally {
    if ($atlas) { $atlas.Dispose() }
    if (Test-Path -LiteralPath $scratch) {
        $resolved = (Resolve-Path -LiteralPath $scratch).Path
        if ($resolved -ne $scratch -or -not $resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase)) {
            throw "Unexpected Rive render directory: $resolved"
        }
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
