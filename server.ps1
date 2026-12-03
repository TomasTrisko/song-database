param(
    [int]$Port = 8080,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$DataDir = Join-Path $RootDir "data"
$SongsJsonPath = Join-Path $DataDir "songs.json"
$PlaylistsJsonPath = Join-Path $DataDir "playlists.json"
$SettingsJsonPath = Join-Path $DataDir "settings.json"
$StagingRoot = Join-Path $DataDir "_staging"
$Utf8NoBom = New-Object System.Text.UTF8Encoding $false
$PlImportState = [hashtable]::Synchronized(@{
    state        = "idle"
    playlistName = ""
    current      = 0
    total        = 0
    currentTitle = ""
    downloaded   = 0
    skipped      = 0
    failed       = 0
    error        = ""
})

function Convert-ImageToSquareJpeg([string]$SourcePath, [string]$DestPath, [string]$FfmpegDir = $null) {
    if (-not (Test-Path $SourcePath -PathType Leaf)) { return $false }
    # Try ffmpeg first (handles webp, png, jpg cleanly and fast)
    $ffExe = $null
    if ($FfmpegDir -and (Test-Path (Join-Path $FfmpegDir "ffmpeg.exe"))) {
        $ffExe = Join-Path $FfmpegDir "ffmpeg.exe"
    } else {
        $cmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
        if ($cmd) { $ffExe = $cmd.Source }
        elseif (Test-Path "C:\ytdlp\ffmpeg.exe") { $ffExe = "C:\ytdlp\ffmpeg.exe" }
    }
    $tmpOut = $DestPath + ".sq.jpg"
    if ($ffExe) {
        try {
            $psi = New-Object System.Diagnostics.ProcessStartInfo
            $psi.FileName = $ffExe
            $psi.Arguments = "-y -i `"$SourcePath`" -vf `"crop='min(iw,ih)':'min(iw,ih)',scale='min(800,iw)':'min(800,ih)'`" -q:v 2 `"$tmpOut`""
            $psi.UseShellExecute = $false
            $psi.CreateNoWindow = $true
            $psi.RedirectStandardOutput = $true
            $psi.RedirectStandardError = $true
            $p = [System.Diagnostics.Process]::Start($psi)
            $p.WaitForExit(15000) | Out-Null
            if ((Test-Path $tmpOut) -and (Get-Item $tmpOut).Length -gt 512) {
                if ($SourcePath -ne $DestPath -and (Test-Path $SourcePath)) { Remove-Item $SourcePath -Force -ErrorAction SilentlyContinue }
                Move-Item -Path $tmpOut -Destination $DestPath -Force
                return $true
            }
            if (Test-Path $tmpOut) { Remove-Item $tmpOut -Force -ErrorAction SilentlyContinue }
        } catch {}
    }
    # Fallback: System.Drawing (handles jpg/png/bmp/gif)
    try {
        Add-Type -AssemblyName System.Drawing -ErrorAction SilentlyContinue
        $img = [System.Drawing.Image]::FromFile($SourcePath)
        try {
            $side = [Math]::Min($img.Width, $img.Height)
            $outSize = [Math]::Min(800, $side)
            $srcX = [int][Math]::Floor(($img.Width - $side) / 2)
            $srcY = [int][Math]::Floor(($img.Height - $side) / 2)
            $bmp = New-Object System.Drawing.Bitmap($outSize, $outSize)
            try {
                $g = [System.Drawing.Graphics]::FromImage($bmp)
                try {
                    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
                    $srcRect = New-Object System.Drawing.Rectangle($srcX, $srcY, $side, $side)
                    $dstRect = New-Object System.Drawing.Rectangle(0, 0, $outSize, $outSize)
                    $g.DrawImage($img, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
                } finally { $g.Dispose() }
                $bmp.Save($tmpOut, [System.Drawing.Imaging.ImageFormat]::Jpeg)
            } finally { $bmp.Dispose() }
        } finally { $img.Dispose() }
        if ((Test-Path $tmpOut) -and (Get-Item $tmpOut).Length -gt 512) {
            if ($SourcePath -ne $DestPath -and (Test-Path $SourcePath)) { Remove-Item $SourcePath -Force -ErrorAction SilentlyContinue }
            Move-Item -Path $tmpOut -Destination $DestPath -Force
            return $true
        }
    } catch {}
    if (Test-Path $tmpOut) { Remove-Item $tmpOut -Force -ErrorAction SilentlyContinue }
    return $false
}

if (-not (Test-Path $DataDir)) {
    New-Item -ItemType Directory -Path $DataDir | Out-Null
}
if (Test-Path $StagingRoot) {
    Remove-Item -Path $StagingRoot -Recurse -Force -ErrorAction SilentlyContinue
}
if (-not (Test-Path $SongsJsonPath)) {
    [System.IO.File]::WriteAllText($SongsJsonPath, "[]", $Utf8NoBom)
}
if (-not (Test-Path $PlaylistsJsonPath)) {
    [System.IO.File]::WriteAllText($PlaylistsJsonPath, "[]", $Utf8NoBom)
}
if (-not (Test-Path $SettingsJsonPath)) {
    [System.IO.File]::WriteAllText($SettingsJsonPath, "{}", $Utf8NoBom)
}

function Get-MimeType([string]$FilePath) {
    $ext = [System.IO.Path]::GetExtension($FilePath).ToLowerInvariant()
    switch ($ext) {
        ".html" { return "text/html; charset=utf-8" }
        ".css" { return "text/css; charset=utf-8" }
        ".js" { return "application/javascript; charset=utf-8" }
        ".json" { return "application/json; charset=utf-8" }
        ".txt" { return "text/plain; charset=utf-8" }
        ".mp3" { return "audio/mpeg" }
        ".wav" { return "audio/wav" }
        ".ogg" { return "audio/ogg" }
        ".flac" { return "audio/flac" }
        ".m4a" { return "audio/mp4" }
        ".aac" { return "audio/aac" }
        ".opus" { return "audio/opus" }
        ".webm" { return "audio/webm" }
        ".png" { return "image/png" }
        ".jpg" { return "image/jpeg" }
        ".jpeg" { return "image/jpeg" }
        ".webp" { return "image/webp" }
        ".gif" { return "image/gif" }
        ".svg" { return "image/svg+xml" }
        default { return "application/octet-stream" }
    }
}

function Get-StatusText([int]$Code) {
    switch ($Code) {
        200 { return "OK" }
        201 { return "Created" }
        206 { return "Partial Content" }
        400 { return "Bad Request" }
        404 { return "Not Found" }
        416 { return "Range Not Satisfiable" }
        500 { return "Internal Server Error" }
        default { return "OK" }
    }
}

function Read-Songs {
    if (-not (Test-Path $SongsJsonPath)) { return @() }
    $raw = [System.IO.File]::ReadAllText($SongsJsonPath, [System.Text.Encoding]::UTF8)
    if ([string]::IsNullOrWhiteSpace($raw)) { return @() }
    $parsed = $raw | ConvertFrom-Json
    if ($null -eq $parsed) { return @() }
    if ($parsed -is [System.Array]) { return @($parsed) }
    return @($parsed)
}

function Write-Songs($Songs) {
    $arr = @($Songs)
    if ($arr.Count -eq 0) {
        $json = "[]"
    }
    else {
        $json = ConvertTo-Json -InputObject $arr -Depth 6
        if ($arr.Count -eq 1 -and -not $json.TrimStart().StartsWith("[")) {
            $json = "[$json]"
        }
    }
    [System.IO.File]::WriteAllText($SongsJsonPath, $json, $Utf8NoBom)
}

function Read-Playlists {
    if (-not (Test-Path $PlaylistsJsonPath)) { return @() }
    $raw = [System.IO.File]::ReadAllText($PlaylistsJsonPath, [System.Text.Encoding]::UTF8)
    if ([string]::IsNullOrWhiteSpace($raw)) { return @() }
    $parsed = $raw | ConvertFrom-Json
    if ($null -eq $parsed) { return @() }
    if ($parsed -is [System.Array]) { return @($parsed) }
    return @($parsed)
}

function Write-Playlists($Playlists) {
    $arr = @($Playlists)
    if ($arr.Count -eq 0) {
        $json = "[]"
    }
    else {
        $json = ConvertTo-Json -InputObject $arr -Depth 6
        if ($arr.Count -eq 1 -and -not $json.TrimStart().StartsWith("[")) {
            $json = "[$json]"
        }
    }
    [System.IO.File]::WriteAllText($PlaylistsJsonPath, $json, $Utf8NoBom)
}

function Get-SafeExtension([string]$Filename, [string]$DefaultExt) {
    if ([string]::IsNullOrWhiteSpace($Filename)) { return $DefaultExt }
    $decoded = [System.Uri]::UnescapeDataString($Filename)
    $ext = [System.IO.Path]::GetExtension($decoded).ToLowerInvariant()
    if ($ext -match "^\.[a-z0-9]{1,8}$") { return $ext }
    return $DefaultExt
}

function Read-HttpRequest($Stream) {
    $ms = New-Object System.IO.MemoryStream
    $buf = New-Object byte[] 4096
    $headerEndIndex = -1

    while ($headerEndIndex -lt 0) {
        $read = $Stream.Read($buf, 0, $buf.Length)
        if ($read -le 0) { return $null }
        $ms.Write($buf, 0, $read)
        $arr = $ms.ToArray()
        for ($i = [Math]::Max(0, $arr.Length - $read - 3); $i -le ($arr.Length - 4); $i++) {
            if ($arr[$i] -eq 13 -and $arr[$i + 1] -eq 10 -and $arr[$i + 2] -eq 13 -and $arr[$i + 3] -eq 10) {
                $headerEndIndex = $i
                break
            }
        }
        if ($arr.Length -gt 65536 -and $headerEndIndex -lt 0) { return $null }
    }

    $allBytes = $ms.ToArray()
    $headerStr = [System.Text.Encoding]::ASCII.GetString($allBytes, 0, $headerEndIndex)
    $bodyOffset = $headerEndIndex + 4
    $initialBodyLen = $allBytes.Length - $bodyOffset
    $initialBody = New-Object byte[] $initialBodyLen
    if ($initialBodyLen -gt 0) {
        [Array]::Copy($allBytes, $bodyOffset, $initialBody, 0, $initialBodyLen)
    }

    $lines = $headerStr -split "`r`n"
    if ($lines.Length -eq 0) { return $null }
    $reqParts = $lines[0] -split " "
    if ($reqParts.Length -lt 2) { return $null }

    $method = $reqParts[0].ToUpperInvariant()
    $rawTarget = $reqParts[1]
    $qIdx = $rawTarget.IndexOf("?")
    $path = if ($qIdx -ge 0) { $rawTarget.Substring(0, $qIdx) } else { $rawTarget }

    $headers = @{}
    for ($i = 1; $i -lt $lines.Length; $i++) {
        $colon = $lines[$i].IndexOf(":")
        if ($colon -gt 0) {
            $k = $lines[$i].Substring(0, $colon).Trim().ToLowerInvariant()
            $v = $lines[$i].Substring($colon + 1).Trim()
            $headers[$k] = $v
        }
    }

    $contentLength = [long]0
    if ($headers.ContainsKey("content-length")) {
        [long]::TryParse($headers["content-length"], [ref]$contentLength) | Out-Null
    }
    if ($headers.ContainsKey("expect") -and $headers["expect"] -match "100-continue") {
        $contBytes = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 100 Continue`r`n`r`n")
        $Stream.Write($contBytes, 0, $contBytes.Length)
        $Stream.Flush()
    }

    return [PSCustomObject]@{
        Method        = $method
        Path          = $path
        Headers       = $headers
        ContentLength = $contentLength
        InitialBody   = $initialBody
    }
}

function Read-BodyBytes($Stream, $Req) {
    $total = $Req.ContentLength
    if ($total -le 0) { return [byte[]]@() }
    $out = New-Object byte[] $total
    $copied = [Math]::Min($Req.InitialBody.Length, $total)
    if ($copied -gt 0) {
        [Array]::Copy($Req.InitialBody, 0, $out, 0, $copied)
    }
    while ($copied -lt $total) {
        $read = $Stream.Read($out, $copied, [int]($total - $copied))
        if ($read -le 0) { break }
        $copied += $read
    }
    return $out
}

function Save-BodyToFile($Stream, $Req, [string]$DestPath) {
    $total = $Req.ContentLength
    $fs = [System.IO.File]::Create($DestPath)
    try {
        $written = [long]0
        if ($Req.InitialBody.Length -gt 0 -and $total -gt 0) {
            $toWrite = [int][Math]::Min($Req.InitialBody.Length, $total)
            $fs.Write($Req.InitialBody, 0, $toWrite)
            $written += $toWrite
        }
        $buf = New-Object byte[] 65536
        while ($written -lt $total) {
            $toRead = [int][Math]::Min($buf.Length, $total - $written)
            $read = $Stream.Read($buf, 0, $toRead)
            if ($read -le 0) { break }
            $fs.Write($buf, 0, $read)
            $written += $read
        }
    }
    finally {
        $fs.Close()
    }
}

function Send-TextResponse($Stream, [int]$StatusCode, [string]$Body, [string]$ContentType = "application/json; charset=utf-8") {
    $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($Body)
    $statusText = Get-StatusText $StatusCode
    $header = "HTTP/1.1 $StatusCode $statusText`r`n" +
    "Content-Type: $ContentType`r`n" +
    "Content-Length: $($bodyBytes.Length)`r`n" +
    "Cache-Control: no-cache`r`n" +
    "Connection: close`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    if ($bodyBytes.Length -gt 0) {
        $Stream.Write($bodyBytes, 0, $bodyBytes.Length)
    }
    $Stream.Flush()
}

function Send-FileResponse($Stream, $Req, [string]$FilePath) {
    $fileInfo = [System.IO.FileInfo]::new($FilePath)
    if (-not $fileInfo.Exists) {
        Send-TextResponse $Stream 404 '{"error":"Soubor nenalezen"}'
        return
    }

    $totalLength = $fileInfo.Length
    $mime = Get-MimeType $FilePath

    if ($totalLength -eq 0) {
        Send-TextResponse $Stream 200 "" $mime
        return
    }

    $start = [long]0
    $end = $totalLength - 1
    $isRange = $false

    if ($Req.Headers.ContainsKey("range") -and $Req.Headers["range"] -match "^bytes=(\d*)-(\d*)$") {
        $isRange = $true
        if ($Matches[1] -ne "") { $start = [long]$Matches[1] }
        if ($Matches[2] -ne "") { $end = [long]$Matches[2] }
        # Cap audio/video range chunks to 512 KB so browser media throttling never blocks the server loop
        if ($mime.StartsWith("audio/") -or $mime.StartsWith("video/")) {
            $maxEnd = [Math]::Min($totalLength - 1, $start + 524287)
            if ($end -gt $maxEnd) { $end = $maxEnd }
        }
        if ($start -ge $totalLength -or $end -ge $totalLength -or $start -gt $end) {
            $h416 = "HTTP/1.1 416 Range Not Satisfiable`r`nContent-Range: bytes */$totalLength`r`nConnection: close`r`n`r`n"
            $b416 = [System.Text.Encoding]::ASCII.GetBytes($h416)
            $Stream.Write($b416, 0, $b416.Length)
            $Stream.Flush()
            return
        }
    }

    $Stream.WriteTimeout = 5000

    $chunkLength = $end - $start + 1
    $statusCode = if ($isRange) { 206 } else { 200 }
    $statusText = Get-StatusText $statusCode
    $header = "HTTP/1.1 $statusCode $statusText`r`n" +
    "Content-Type: $mime`r`n" +
    "Accept-Ranges: bytes`r`n" +
    "Content-Length: $chunkLength`r`n"
    if ($mime.StartsWith("image/")) {
        $header += "Cache-Control: public, max-age=31536000, immutable`r`n"
    }
    if ($isRange) {
        $header += "Content-Range: bytes $start-$end/$totalLength`r`n"
    }
    $header += "Connection: close`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)

    $fs = [System.IO.File]::OpenRead($FilePath)
    try {
        if ($start -gt 0) {
            $fs.Seek($start, [System.IO.SeekOrigin]::Begin) | Out-Null
        }
        $buffer = New-Object byte[] 65536
        $remaining = $chunkLength
        while ($remaining -gt 0) {
            $toRead = [int][Math]::Min($buffer.Length, $remaining)
            $read = $fs.Read($buffer, 0, $toRead)
            if ($read -le 0) { break }
            $Stream.Write($buffer, 0, $read)
            $remaining -= $read
        }
        $Stream.Flush()
    }
    catch {
        # Client disconnected mid-stream (normal during audio seeking)
    }
    finally {
        $fs.Close()
    }
}

function Get-HttpText([string]$Url, [hashtable]$ExtraHeaders = $null, [int]$TimeoutMs = 6000) {
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $req = [System.Net.HttpWebRequest]::Create($Url)
        $req.Method = "GET"
        $req.Timeout = $TimeoutMs
        $req.ReadWriteTimeout = $TimeoutMs
        $req.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) SongDatabase/1.0"
        $req.AutomaticDecompression = [System.Net.DecompressionMethods]::GZip -bor [System.Net.DecompressionMethods]::Deflate
        if ($ExtraHeaders) {
            foreach ($k in $ExtraHeaders.Keys) {
                if ($k -ieq "Referer") { $req.Referer = [string]$ExtraHeaders[$k] }
                elseif ($k -ieq "Accept") { $req.Accept = [string]$ExtraHeaders[$k] }
                else { $req.Headers.Add($k, [string]$ExtraHeaders[$k]) }
            }
        }
        $resp = $req.GetResponse()
        try {
            $sr = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8)
            try { return $sr.ReadToEnd() }
            finally { $sr.Close() }
        }
        finally {
            $resp.Close()
        }
    }
    catch {
        return $null
    }
}

function Get-CleanLyricsTitle([string]$RawTitle) {
    if ([string]::IsNullOrWhiteSpace($RawTitle)) { return "" }
    $t = $RawTitle
    $t = $t -replace "\s*[\(\[][^\)\]]*(slowed|sped\s*up|reverb|nightcore|official|lyric|audio|video|hd|4k|visualizer|remaster|explicit|clean|version|edit|feat\.?|ft\.?|prod\.?)[^\)\]]*[\)\]]", ""
    $t = $t -replace "\s+(feat\.?|ft\.?)\s+.*$", ""
    $t = ($t -replace "\s+", " ").Trim()
    if ([string]::IsNullOrWhiteSpace($t)) { return $RawTitle.Trim() }
    return $t
}

function Find-SongLyrics([string]$Title, [string]$Artist = "", [string]$Album = "", [int]$Duration = 0) {
    $cleanTitle = Get-CleanLyricsTitle $Title
    $cleanArtist = ($Artist -replace "\s*(,|&|feat\.?|ft\.?|x)\s+.*$", "").Trim()
    if ([string]::IsNullOrWhiteSpace($cleanArtist)) { $cleanArtist = $Artist.Trim() }

    $fallbackPlain = ""
    $fallbackSource = ""
    $foundAlbum = ""

    # 1. LRCLIB (exact get -> search -> cleaned-title search)
    $lrcFound = $null
    if (-not [string]::IsNullOrWhiteSpace($Artist)) {
        $qUrl = "https://lrclib.net/api/get?track_name=" + [System.Uri]::EscapeDataString($Title) +
            "&artist_name=" + [System.Uri]::EscapeDataString($Artist)
        if (-not [string]::IsNullOrWhiteSpace($Album)) {
            $qUrl += "&album_name=" + [System.Uri]::EscapeDataString($Album)
        }
        if ($Duration -gt 0) {
            $qUrl += "&duration=$Duration"
        }
        $lrcRaw = Get-HttpText $qUrl
        if ($lrcRaw) {
            try { $lrcFound = $lrcRaw | ConvertFrom-Json } catch {}
        }
    }

    if ($null -eq $lrcFound -or (-not $lrcFound.syncedLyrics -and -not $lrcFound.plainLyrics)) {
        $queries = @()
        $q1 = if ($Artist) { "$Artist $Title" } else { $Title }
        $queries += $q1
        $q2 = if ($cleanArtist) { "$cleanArtist $cleanTitle" } else { $cleanTitle }
        if ($q2 -ine $q1) { $queries += $q2 }

        foreach ($sq in $queries) {
            $sUrl = "https://lrclib.net/api/search?q=" + [System.Uri]::EscapeDataString($sq)
            $sRaw = Get-HttpText $sUrl
            if ($sRaw) {
                try {
                    $sArr = @($sRaw | ConvertFrom-Json)
                    if ($sArr.Count -gt 0) {
                        $best = $sArr | Where-Object { $_.syncedLyrics } | Select-Object -First 1
                        if (-not $best) { $best = $sArr | Where-Object { $_.plainLyrics } | Select-Object -First 1 }
                        if ($best) {
                            $lrcFound = $best
                            break
                        }
                    }
                }
                catch {}
            }
        }
    }

    if ($lrcFound) {
        if ($lrcFound.albumName) { $foundAlbum = [string]$lrcFound.albumName }
        if ($lrcFound.syncedLyrics) {
            return [PSCustomObject]@{
                lyrics    = ([string]$lrcFound.syncedLyrics).Trim()
                synced    = $true
                source    = "LRCLIB"
                albumName = $foundAlbum
            }
        }
        if ($lrcFound.plainLyrics) {
            $fallbackPlain = ([string]$lrcFound.plainLyrics).Trim()
            $fallbackSource = "LRCLIB"
        }
    }

    # 2. NetEase Cloud Music (synced LRC timestamps)
    $neHeaders = @{ "Referer" = "https://music.163.com/" }
    $neQuery = if ($cleanArtist) { "$cleanArtist $cleanTitle" } else { $cleanTitle }
    $neSearchUrl = "https://music.163.com/api/search/get?type=1&s=" + [System.Uri]::EscapeDataString($neQuery) + "&limit=5"
    $neSearchRaw = Get-HttpText $neSearchUrl $neHeaders 5500
    if ($neSearchRaw) {
        try {
            $neSearch = $neSearchRaw | ConvertFrom-Json
            $songs = if ($neSearch -and $neSearch.result -and $neSearch.result.songs) { @($neSearch.result.songs) } else { @() }
            if ($songs.Count -gt 0) {
                $chosen = $null
                if (-not [string]::IsNullOrWhiteSpace($cleanArtist)) {
                    $chosen = $songs | Where-Object {
                        $_.artists -and (@($_.artists | Where-Object { $_.name -and $_.name.ToLowerInvariant().Contains($cleanArtist.ToLowerInvariant()) }).Count -gt 0)
                    } | Select-Object -First 1
                }
                if (-not $chosen) { $chosen = $songs | Select-Object -First 1 }

                if ($chosen -and $chosen.id) {
                    $neLrcUrl = "https://music.163.com/api/song/lyric?id=$($chosen.id)&lv=1"
                    $neLrcRaw = Get-HttpText $neLrcUrl $neHeaders 5500
                    if ($neLrcRaw) {
                        $neLrcObj = $neLrcRaw | ConvertFrom-Json
                        $neText = if ($neLrcObj -and $neLrcObj.lrc -and $neLrcObj.lrc.lyric) { ([string]$neLrcObj.lrc.lyric).Trim() } else { "" }
                        if ($neText -and $neText -notmatch "纯音乐，请欣赏") {
                            if ($neText -match "\[\d{1,2}:\d{2}") {
                                if (-not $foundAlbum -and $chosen.album -and $chosen.album.name) {
                                    $foundAlbum = [string]$chosen.album.name
                                }
                                return [PSCustomObject]@{
                                    lyrics    = $neText
                                    synced    = $true
                                    source    = "NetEase"
                                    albumName = $foundAlbum
                                }
                            }
                            elseif (-not $fallbackPlain) {
                                $fallbackPlain = $neText
                                $fallbackSource = "NetEase"
                            }
                        }
                    }
                }
            }
        }
        catch {}
    }

    # If LRCLIB/NetEase already had plain lyrics, return them before trying plain-only APIs
    if ($fallbackPlain) {
        return [PSCustomObject]@{
            lyrics    = $fallbackPlain
            synced    = $false
            source    = $fallbackSource
            albumName = $foundAlbum
        }
    }

    # 3. Lyrist (Genius / Musixmatch aggregator)
    $lyristUrl = if (-not [string]::IsNullOrWhiteSpace($cleanArtist)) {
        "https://lyrist.vercel.app/api/" + [System.Uri]::EscapeDataString($cleanTitle) + "/" + [System.Uri]::EscapeDataString($cleanArtist)
    }
    else {
        "https://lyrist.vercel.app/api/" + [System.Uri]::EscapeDataString($cleanTitle)
    }
    $lyristRaw = Get-HttpText $lyristUrl $null 6000
    if ($lyristRaw) {
        try {
            $lyristObj = $lyristRaw | ConvertFrom-Json
            if ($lyristObj -and $lyristObj.lyrics -and -not [string]::IsNullOrWhiteSpace([string]$lyristObj.lyrics)) {
                return [PSCustomObject]@{
                    lyrics    = ([string]$lyristObj.lyrics).Trim()
                    synced    = $false
                    source    = "Lyrist"
                    albumName = $foundAlbum
                }
            }
        }
        catch {}
    }

    # 4. lyrics.ovh fallback
    if (-not [string]::IsNullOrWhiteSpace($Artist)) {
        $ovhPairs = @(
            @{ a = $Artist; t = $Title }
        )
        if ($cleanTitle -ine $Title -or $cleanArtist -ine $Artist) {
            $ovhPairs += @{ a = $cleanArtist; t = $cleanTitle }
        }
        foreach ($pair in $ovhPairs) {
            $ovhUrl = "https://api.lyrics.ovh/v1/" + [System.Uri]::EscapeDataString($pair.a) + "/" + [System.Uri]::EscapeDataString($pair.t)
            $ovhRaw = Get-HttpText $ovhUrl $null 6000
            if ($ovhRaw) {
                try {
                    $ovhObj = $ovhRaw | ConvertFrom-Json
                    if ($ovhObj -and $ovhObj.lyrics -and -not [string]::IsNullOrWhiteSpace([string]$ovhObj.lyrics)) {
                        return [PSCustomObject]@{
                            lyrics    = ([string]$ovhObj.lyrics).Trim()
                            synced    = $false
                            source    = "lyrics.ovh"
                            albumName = $foundAlbum
                        }
                    }
                }
                catch {}
            }
        }
    }

    return [PSCustomObject]@{
        lyrics    = ""
        synced    = $false
        source    = ""
        albumName = $foundAlbum
    }
}

# Start TcpListener on first available port
$listener = $null
$boundPort = $Port
for ($p = $Port; $p -lt ($Port + 20); $p++) {
    $tryListener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $p)
    try {
        $tryListener.Start()
        $listener = $tryListener
        $boundPort = $p
        break
    }
    catch {
        try { $tryListener.Stop() } catch {}
    }
}

if ($null -eq $listener) {
    Write-Host "Nepodarilo se spustit server na zadnem portu ($Port-$($Port+19))." -ForegroundColor Red
    exit 1
}

$url = "http://127.0.0.1:$boundPort/"
Write-Host ""
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  Databaze pisnicek bezi na: $url" -ForegroundColor Green
Write-Host "  Slozka s daty: $DataDir" -ForegroundColor Gray
Write-Host "  Pro ukonceni zavrete toto okno nebo Ctrl+C" -ForegroundColor DarkGray
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host ""

if (-not $NoBrowser) {
    Start-Process $url
}

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.NoDelay = $true
            $client.ReceiveTimeout = 2000
            $client.SendTimeout = 10000
            $stream = $client.GetStream()
            $req = Read-HttpRequest $stream
            if ($null -eq $req) { continue }
            if ($req.ContentLength -gt 0) { $client.ReceiveTimeout = 60000 }

            $method = $req.Method
            $path = $req.Path

            # GET / or /index.html, /style.css, /script.js
            if ($method -eq "GET" -and ($path -eq "/" -or $path -eq "/index.html")) {
                Send-FileResponse $stream $req (Join-Path $RootDir "index.html")
                continue
            }
            if ($method -eq "GET" -and $path -eq "/style.css") {
                Send-FileResponse $stream $req (Join-Path $RootDir "style.css")
                continue
            }
            if ($method -eq "GET" -and $path -eq "/script.js") {
                Send-FileResponse $stream $req (Join-Path $RootDir "script.js")
                continue
            }

            # GET /api/ping
            if ($method -eq "GET" -and $path -eq "/api/ping") {
                $info = @{ ok = $true; dataDir = $DataDir } | ConvertTo-Json -Compress
                Send-TextResponse $stream 200 $info
                continue
            }

            # GET /api/songs
            if ($method -eq "GET" -and $path -eq "/api/songs") {
                $raw = [System.IO.File]::ReadAllText($SongsJsonPath, [System.Text.Encoding]::UTF8)
                if ([string]::IsNullOrWhiteSpace($raw)) { $raw = "[]" }
                Send-TextResponse $stream 200 $raw
                continue
            }

            # POST /api/songs
            if ($method -eq "POST" -and $path -eq "/api/songs") {
                $bodyBytes = Read-BodyBytes $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json

                $title = if ($body.title) { [string]$body.title } else { "Bez názvu" }
                $artist = if ($body.artist) { [string]$body.artist } else { "" }
                $album = if ($body.album) { [string]$body.album } else { "" }
                $lyrics = if ($body.lyrics) { [string]$body.lyrics } else { "" }

                $id = "song_" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + "_" + ([Guid]::NewGuid().ToString("N").Substring(0, 6))
                $songDir = Join-Path $DataDir $id
                New-Item -ItemType Directory -Path $songDir -Force | Out-Null

                if (-not [string]::IsNullOrWhiteSpace($lyrics)) {
                    [System.IO.File]::WriteAllText((Join-Path $songDir "lyrics.txt"), $lyrics, $Utf8NoBom)
                }

                $newSong = [PSCustomObject]@{
                    id        = $id
                    title     = $title.Trim()
                    artist    = $artist.Trim()
                    album     = $album.Trim()
                    lyrics    = $lyrics
                    audioFile = $null
                    coverFile = $null
                    createdAt = (Get-Date).ToString("o")
                }

                # Attach staged files from /api/import-url if provided
                if ($body.stagingToken -and ([string]$body.stagingToken -match "^[a-zA-Z0-9_-]+$")) {
                    $stageDir = Join-Path $StagingRoot ([string]$body.stagingToken)
                    if (Test-Path $stageDir) {
                        $useAudio = if ($null -ne $body.useStagedAudio) { [bool]$body.useStagedAudio } else { $true }
                        $useCover = if ($null -ne $body.useStagedCover) { [bool]$body.useStagedCover } else { $true }
                        if ($useAudio) {
                            $stAudio = Get-ChildItem $stageDir -Filter "audio.*" -File | Select-Object -First 1
                            if ($stAudio) {
                                Move-Item -Path $stAudio.FullName -Destination (Join-Path $songDir $stAudio.Name) -Force
                                $newSong.audioFile = "/data/$id/$($stAudio.Name)"
                            }
                        }
                        if ($useCover) {
                            $stCover = Get-ChildItem $stageDir -Filter "cover.*" -File | Select-Object -First 1
                            if ($stCover) {
                                Move-Item -Path $stCover.FullName -Destination (Join-Path $songDir $stCover.Name) -Force
                                $newSong.coverFile = "/data/$id/$($stCover.Name)"
                            }
                        }
                        Remove-Item -Path $stageDir -Recurse -Force -ErrorAction SilentlyContinue
                    }
                }

                $songs = @(Read-Songs)
                $songs = @($newSong) + $songs
                Write-Songs $songs

                Send-TextResponse $stream 201 ($newSong | ConvertTo-Json -Depth 4)
                continue
            }

            # POST /api/songs/{id}/audio or /cover
            if ($method -eq "POST" -and $path -match "^/api/songs/([a-zA-Z0-9_-]+)/(audio|cover)$") {
                $id = $Matches[1]
                $kind = $Matches[2]
                $songs = @(Read-Songs)
                $target = $songs | Where-Object { $_.id -eq $id } | Select-Object -First 1

                if ($null -eq $target) {
                    Send-TextResponse $stream 404 '{"error":"Písnička nenalezena"}'
                    continue
                }

                $songDir = Join-Path $DataDir $id
                if (-not (Test-Path $songDir)) {
                    New-Item -ItemType Directory -Path $songDir -Force | Out-Null
                }

                $origName = if ($req.Headers.ContainsKey("x-filename")) { $req.Headers["x-filename"] } else { "" }
                $defaultExt = if ($kind -eq "audio") { ".mp3" } else { ".jpg" }
                $ext = Get-SafeExtension $origName $defaultExt
                $fileName = "$kind$ext"
                $destPath = Join-Path $songDir $fileName

                $oldRel = if ($kind -eq "audio") { $target.audioFile } else { $target.coverFile }
                if ($oldRel) {
                    $oldName = Split-Path -Leaf $oldRel
                    $oldPath = Join-Path $songDir $oldName
                    if ((Test-Path $oldPath) -and ($oldPath -ne $destPath)) {
                        Remove-Item $oldPath -Force -ErrorAction SilentlyContinue
                    }
                }

                Save-BodyToFile $stream $req $destPath

                if ($kind -eq "cover") {
                    $sqPath = Join-Path $songDir "cover.jpg"
                    if (Convert-ImageToSquareJpeg $destPath $sqPath) {
                        $fileName = "cover.jpg"
                    }
                }

                $relUrl = "/data/$id/$fileName"
                if ($kind -eq "audio") {
                    $target.audioFile = $relUrl
                }
                else {
                    $target.coverFile = $relUrl
                }
                Write-Songs $songs

                Send-TextResponse $stream 200 ($target | ConvertTo-Json -Depth 4)
                continue
            }

            # DELETE /api/songs/{id}/cover
            if ($method -eq "DELETE" -and $path -match "^/api/songs/([a-zA-Z0-9_-]+)/cover$") {
                $id = $Matches[1]
                $songs = @(Read-Songs)
                $target = $songs | Where-Object { $_.id -eq $id } | Select-Object -First 1
                if ($null -eq $target) {
                    Send-TextResponse $stream 404 '{"error":"Písnička nenalezena"}'
                    continue
                }
                if ($target.coverFile) {
                    $oldName = Split-Path -Leaf $target.coverFile
                    $oldPath = Join-Path (Join-Path $DataDir $id) $oldName
                    if (Test-Path $oldPath) { Remove-Item $oldPath -Force -ErrorAction SilentlyContinue }
                    $target.coverFile = $null
                    Write-Songs $songs
                }
                Send-TextResponse $stream 200 ($target | ConvertTo-Json -Depth 4)
                continue
            }

            # PUT /api/songs/{id}
            if ($method -eq "PUT" -and $path -match "^/api/songs/([a-zA-Z0-9_-]+)$") {
                $id = $Matches[1]
                $bodyBytes = Read-BodyBytes $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json

                $songs = @(Read-Songs)
                $target = $songs | Where-Object { $_.id -eq $id } | Select-Object -First 1

                if ($null -eq $target) {
                    Send-TextResponse $stream 404 '{"error":"Písnička nenalezena"}'
                    continue
                }

                if ($null -ne $body.title) { $target.title = ([string]$body.title).Trim() }
                if ($null -ne $body.artist) { $target.artist = ([string]$body.artist).Trim() }
                if ($null -ne $body.album) { $target.album = ([string]$body.album).Trim() }
                if ($null -ne $body.lyrics) {
                    $target.lyrics = [string]$body.lyrics
                    $songDir = Join-Path $DataDir $id
                    if (-not (Test-Path $songDir)) { New-Item -ItemType Directory -Path $songDir -Force | Out-Null }
                    $lyricsFile = Join-Path $songDir "lyrics.txt"
                    if ([string]::IsNullOrWhiteSpace($target.lyrics)) {
                        if (Test-Path $lyricsFile) { Remove-Item $lyricsFile -Force -ErrorAction SilentlyContinue }
                    }
                    else {
                        [System.IO.File]::WriteAllText($lyricsFile, $target.lyrics, $Utf8NoBom)
                    }
                }

                Write-Songs $songs
                Send-TextResponse $stream 200 ($target | ConvertTo-Json -Depth 4)
                continue
            }

            # DELETE /api/songs/{id}
            if ($method -eq "DELETE" -and $path -match "^/api/songs/([a-zA-Z0-9_-]+)$") {
                $id = $Matches[1]
                $songs = @(Read-Songs)
                $remaining = @($songs | Where-Object { $_.id -ne $id })
                Write-Songs $remaining

                # Also remove deleted song from any playlists
                $playlists = @(Read-Playlists)
                $plChanged = $false
                foreach ($pl in $playlists) {
                    $curIds = @($pl.songIds | Where-Object { $_ -ne $id })
                    if ($curIds.Count -ne @($pl.songIds).Count) {
                        $pl.songIds = [string[]]$curIds
                        $plChanged = $true
                    }
                }
                if ($plChanged) { Write-Playlists $playlists }

                $songDir = Join-Path $DataDir $id
                if (Test-Path $songDir) {
                    Remove-Item -Path $songDir -Recurse -Force -ErrorAction SilentlyContinue
                }

                Send-TextResponse $stream 200 '{"deleted":true}'
                continue
            }

            # GET /api/playlists
            if ($method -eq "GET" -and $path -eq "/api/playlists") {
                $raw = [System.IO.File]::ReadAllText($PlaylistsJsonPath, [System.Text.Encoding]::UTF8)
                if ([string]::IsNullOrWhiteSpace($raw)) { $raw = "[]" }
                Send-TextResponse $stream 200 $raw
                continue
            }

            # POST /api/playlists
            if ($method -eq "POST" -and $path -eq "/api/playlists") {
                $bodyBytes = Read-BodyBytes $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json

                $name = if ($body.name) { ([string]$body.name).Trim() } else { "Nový playlist" }
                if ([string]::IsNullOrWhiteSpace($name)) { $name = "Nový playlist" }
                $songIds = [string[]]@()
                if ($null -ne $body.songIds) {
                    $songIds = [string[]]@($body.songIds | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
                }

                $plId = "pl_" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + "_" + ([Guid]::NewGuid().ToString("N").Substring(0, 5))
                $newPl = [PSCustomObject]@{
                    id        = $plId
                    name      = $name
                    songIds   = $songIds
                    createdAt = (Get-Date).ToString("o")
                }

                $playlists = @(Read-Playlists)
                $playlists = $playlists + @($newPl)
                Write-Playlists $playlists

                Send-TextResponse $stream 201 ($newPl | ConvertTo-Json -Depth 4)
                continue
            }

            # PUT /api/playlists/{id}
            if ($method -eq "PUT" -and $path -match "^/api/playlists/([a-zA-Z0-9_-]+)$") {
                $plId = $Matches[1]
                $bodyBytes = Read-BodyBytes $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json

                $playlists = @(Read-Playlists)
                $target = $playlists | Where-Object { $_.id -eq $plId } | Select-Object -First 1
                if ($null -eq $target) {
                    Send-TextResponse $stream 404 '{"error":"Playlist nenalezen"}'
                    continue
                }

                if ($null -ne $body.name) {
                    $trimmedName = ([string]$body.name).Trim()
                    if (-not [string]::IsNullOrWhiteSpace($trimmedName)) {
                        $target.name = $trimmedName
                    }
                }
                if ($null -ne $body.songIds) {
                    $target.songIds = [string[]]@($body.songIds | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
                }

                Write-Playlists $playlists
                Send-TextResponse $stream 200 ($target | ConvertTo-Json -Depth 4)
                continue
            }

            # DELETE /api/playlists/{id}
            if ($method -eq "DELETE" -and $path -match "^/api/playlists/([a-zA-Z0-9_-]+)$") {
                $plId = $Matches[1]
                $playlists = @(Read-Playlists)
                $remaining = @($playlists | Where-Object { $_.id -ne $plId })
                Write-Playlists $remaining
                Send-TextResponse $stream 200 '{"deleted":true}'
                continue
            }

            # POST /api/find-lyrics (LRCLIB -> NetEase LRC -> Lyrist -> lyrics.ovh)
            if ($method -eq "POST" -and $path -eq "/api/find-lyrics") {
                $bodyBytes = Read-BodyBytes $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json

                $title = if ($body.title) { ([string]$body.title).Trim() } else { "" }
                $artist = if ($body.artist) { ([string]$body.artist).Trim() } else { "" }
                $album = if ($body.album) { ([string]$body.album).Trim() } else { "" }
                $duration = if ($body.duration) { [int][Math]::Round([double]$body.duration) } else { 0 }

                if ([string]::IsNullOrWhiteSpace($title)) {
                    Send-TextResponse $stream 400 '{"error":"Chybí název písničky"}'
                    continue
                }

                $found = Find-SongLyrics -Title $title -Artist $artist -Album $album -Duration $duration
                if ([string]::IsNullOrWhiteSpace($found.lyrics)) {
                    Send-TextResponse $stream 404 '{"error":"Lyrics nebyly nalezeny v LRCLIB, NetEase, Lyrist ani lyrics.ovh."}'
                    continue
                }

                $respObj = [PSCustomObject]@{
                    lyrics = $found.lyrics
                    synced = $found.synced
                    source = $found.source
                }
                Send-TextResponse $stream 200 ($respObj | ConvertTo-Json -Depth 4)
                continue
            }

            # POST /api/import-url (YouTube / YouTube Music via local yt-dlp + ffmpeg + LRCLIB lyrics)
            if ($method -eq "POST" -and $path -eq "/api/import-url") {
                $client.ReceiveTimeout = 180000
                $client.SendTimeout = 180000
                $bodyBytes = Read-BodyBytes $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json
                $url = if ($body.url) { ([string]$body.url).Trim() } else { "" }
                $convertToMp3 = if ($null -ne $body.convertToMp3) { [bool]$body.convertToMp3 } else { $false }
                $convertCoverToJpg = if ($null -ne $body.convertCoverToJpg) { [bool]$body.convertCoverToJpg } else { $false }

                if ($url -notmatch "^https?://") {
                    Send-TextResponse $stream 400 '{"error":"Zadej platný odkaz (http:// nebo https://)"}'
                    continue
                }

                # Locate yt-dlp & ffmpeg already installed on system
                $ytdlpCmd = Get-Command yt-dlp -ErrorAction SilentlyContinue
                $ytdlpExe = if ($ytdlpCmd) { $ytdlpCmd.Source } elseif (Test-Path "C:\ytdlp\yt-dlp.exe") { "C:\ytdlp\yt-dlp.exe" } else { $null }
                if (-not $ytdlpExe) {
                    Send-TextResponse $stream 500 '{"error":"Nebyl nalezen yt-dlp.exe na tomto počítači."}'
                    continue
                }

                $ffmpegCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
                $ffmpegDir = if ($ffmpegCmd) { Split-Path -Parent $ffmpegCmd.Source } elseif (Test-Path "C:\ytdlp\ffmpeg.exe") { "C:\ytdlp" } else { $null }

                $token = "imp_" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + "_" + ([Guid]::NewGuid().ToString("N").Substring(0, 6))
                $stageDir = Join-Path $StagingRoot $token
                New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

                $outTemplate = Join-Path $stageDir "media.%(ext)s"
                $ytArgs = @(
                    "--no-playlist",
                    "--no-warnings",
                    "--no-mtime",
                    "--no-part",
                    "--concurrent-fragments", "4",
                    "--socket-timeout", "15",
                    "--print-json"
                )
                if ($convertToMp3) {
                    $ytArgs += @("-x", "--audio-format", "mp3", "--audio-quality", "0")
                } else {
                    $ytArgs += @("-f", "`"bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio`"")
                }
                $ytArgs += "--write-thumbnail"
                if ($convertCoverToJpg) {
                    $ytArgs += @("--convert-thumbnails", "jpg")
                }
                $ytArgs += @("-o", "`"$outTemplate`"")
                if ($ffmpegDir) {
                    $ytArgs += @("--ffmpeg-location", "`"$ffmpegDir`"")
                }
                $ytArgs += "`"$url`""

                $psi = New-Object System.Diagnostics.ProcessStartInfo
                $psi.FileName = $ytdlpExe
                $psi.Arguments = ($ytArgs -join " ")
                $psi.UseShellExecute = $false
                $psi.CreateNoWindow = $true
                $psi.RedirectStandardOutput = $true
                $psi.RedirectStandardError = $true
                $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
                $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8

                $proc = New-Object System.Diagnostics.Process
                $proc.StartInfo = $psi
                [void]$proc.Start()
                $stdOut = $proc.StandardOutput.ReadToEnd()
                $stdErr = $proc.StandardError.ReadToEnd()
                $proc.WaitForExit()

                $meta = $null
                foreach ($line in ($stdOut -split "`r?`n")) {
                    $tr = $line.Trim()
                    if ($tr.StartsWith("{") -and $tr.EndsWith("}")) {
                        try { $meta = $tr | ConvertFrom-Json; break } catch {}
                    }
                }

                # Rename downloaded audio & cover into clean audio.* / cover.*
                $audioObj = Get-ChildItem $stageDir -File | Where-Object { $_.Extension -in @(".mp3", ".m4a", ".opus", ".webm", ".ogg", ".wav", ".flac") } | Select-Object -First 1
                $hasAudio = $false
                $audioName = $null
                if ($audioObj) {
                    $audioName = "audio" + $audioObj.Extension.ToLowerInvariant()
                    Move-Item -Path $audioObj.FullName -Destination (Join-Path $stageDir $audioName) -Force
                    $hasAudio = $true
                }

                $coverObj = Get-ChildItem $stageDir -File | Where-Object { $_.Extension -in @(".jpg", ".jpeg", ".png", ".webp") } | Select-Object -First 1
                $hasCover = $false
                $coverPreviewUrl = $null
                if ($coverObj) {
                    $sqCoverPath = Join-Path $stageDir "cover.jpg"
                    if (Convert-ImageToSquareJpeg $coverObj.FullName $sqCoverPath $ffmpegDir) {
                        $coverName = "cover.jpg"
                    } else {
                        $coverName = "cover" + $coverObj.Extension.ToLowerInvariant()
                        Move-Item -Path $coverObj.FullName -Destination (Join-Path $stageDir $coverName) -Force
                    }
                    $hasCover = $true
                    $coverPreviewUrl = "/api/staging/$token/$coverName"
                }

                if (-not $hasAudio -and $null -eq $meta) {
                    Remove-Item -Path $stageDir -Recurse -Force -ErrorAction SilentlyContinue
                    $msg = if ($stdErr) { ($stdErr -split "`r?`n" | Select-Object -Last 1) } else { "Nepodařilo se stáhnout z odkazu." }
                    $safeErr = @{ error = $msg } | ConvertTo-Json -Compress
                    Send-TextResponse $stream 500 $safeErr
                    continue
                }

                # Extract clean title, artist, album
                $title = ""
                $artist = ""
                $album = ""
                $duration = 0

                if ($meta) {
                    if ($meta.track) { $title = [string]$meta.track }
                    elseif ($meta.title) { $title = [string]$meta.title }

                    if ($meta.artist) { $artist = [string]$meta.artist }
                    elseif ($meta.artists -and $meta.artists.Count -gt 0) { $artist = [string]$meta.artists[0] }
                    elseif ($meta.creator) { $artist = [string]$meta.creator }
                    elseif ($meta.uploader) { $artist = ([string]$meta.uploader) -replace "\s*-\s*Topic$", "" }
                    elseif ($meta.channel) { $artist = ([string]$meta.channel) -replace "\s*-\s*Topic$", "" }

                    if ($meta.album) { $album = [string]$meta.album }
                    if ($meta.duration) { $duration = [int][Math]::Round([double]$meta.duration) }

                    # Clean "Artist - Song (Official Video)" when track tag wasn't provided
                    if (-not $meta.track -and $title -match "^(.+?)\s+-\s+(.+)$") {
                        $candArtist = $Matches[1].Trim()
                        $candTitle = $Matches[2].Trim()
                        if ([string]::IsNullOrWhiteSpace($artist) -or $artist -eq $meta.uploader) {
                            $artist = $candArtist
                        }
                        $title = $candTitle
                    }
                    $title = ($title -replace "\s*[\(\[](Official\s*(Music\s*)?Video|Official\s*Audio|Lyric\s*Video|Lyrics|HD|4K)[\)\]]", "").Trim()
                }

                # Try fetching synced/plain lyrics (LRCLIB -> NetEase LRC -> Lyrist -> lyrics.ovh)
                $lyrics = ""
                $lyricsSynced = $false
                if (-not [string]::IsNullOrWhiteSpace($title)) {
                    $foundLrc = Find-SongLyrics -Title $title -Artist $artist -Album $album -Duration $duration
                    if ($foundLrc -and -not [string]::IsNullOrWhiteSpace($foundLrc.lyrics)) {
                        $lyrics = $foundLrc.lyrics
                        $lyricsSynced = [bool]$foundLrc.synced
                    }
                    if ([string]::IsNullOrWhiteSpace($album) -and $foundLrc -and -not [string]::IsNullOrWhiteSpace($foundLrc.albumName)) {
                        $album = $foundLrc.albumName
                    }
                }

                $respObj = [PSCustomObject]@{
                    token           = $token
                    title           = $title
                    artist          = $artist
                    album           = $album
                    lyrics          = $lyrics
                    lyricsSynced    = $lyricsSynced
                    hasAudio        = $hasAudio
                    audioName       = $audioName
                    hasCover        = $hasCover
                    coverPreviewUrl = $coverPreviewUrl
                }
                Send-TextResponse $stream 200 ($respObj | ConvertTo-Json -Depth 4)
                continue
            }

            # GET /api/staging/{token}/{filename}
            if ($method -eq "GET" -and $path -match "^/api/staging/([a-zA-Z0-9_-]+)/([a-zA-Z0-9._-]+)$") {
                $token = $Matches[1]
                $fileName = $Matches[2]
                $filePath = Join-Path (Join-Path $StagingRoot $token) $fileName
                Send-FileResponse $stream $req $filePath
                continue
            }

            # DELETE /api/staging/{token}
            if ($method -eq "DELETE" -and $path -match "^/api/staging/([a-zA-Z0-9_-]+)$") {
                $token = $Matches[1]
                $stageDir = Join-Path $StagingRoot $token
                if (Test-Path $stageDir) {
                    Remove-Item -Path $stageDir -Recurse -Force -ErrorAction SilentlyContinue
                }
                Send-TextResponse $stream 200 '{"cleaned":true}'
                continue
            }

            # POST /api/import-playlist (Download whole YouTube / YT Music playlist in background runspace)
            if ($method -eq "POST" -and $path -eq "/api/import-playlist") {
                $bodyBytes = Read-BodyBytes $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json
                $plUrl = if ($body.url) { ([string]$body.url).Trim() } else { "" }
                $customPlName = if ($body.playlistName) { ([string]$body.playlistName).Trim() } else { "" }
                $convertMp3 = if ($null -ne $body.convertToMp3) { [bool]$body.convertToMp3 } else { $true }

                if ($plUrl -notmatch "^https?://") {
                    Send-TextResponse $stream 400 '{"error":"Zadej platný odkaz na playlist (http:// nebo https://)"}'
                    continue
                }
                if ($PlImportState["state"] -eq "running") {
                    Send-TextResponse $stream 200 ($PlImportState | ConvertTo-Json -Compress)
                    continue
                }

                $ytdlpCmd = Get-Command yt-dlp -ErrorAction SilentlyContinue
                $ytdlpExe = if ($ytdlpCmd) { $ytdlpCmd.Source } elseif (Test-Path "C:\ytdlp\yt-dlp.exe") { "C:\ytdlp\yt-dlp.exe" } else { $null }
                if (-not $ytdlpExe) {
                    Send-TextResponse $stream 500 '{"error":"Nebyl nalezen yt-dlp.exe na tomto počítači."}'
                    continue
                }
                $ffmpegCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
                $ffmpegDir = if ($ffmpegCmd) { Split-Path -Parent $ffmpegCmd.Source } elseif (Test-Path "C:\ytdlp\ffmpeg.exe") { "C:\ytdlp" } else { $null }

                $PlImportState["state"] = "running"
                $PlImportState["playlistName"] = if ($customPlName) { $customPlName } else { "Načítám playlist..." }
                $PlImportState["current"] = 0
                $PlImportState["total"] = 0
                $PlImportState["currentTitle"] = "Načítám seznam skladeb..."
                $PlImportState["downloaded"] = 0
                $PlImportState["skipped"] = 0
                $PlImportState["failed"] = 0
                $PlImportState["error"] = ""

                $psBg = [PowerShell]::Create()
                $psBg.AddScript({
                    param($Url, $CustomName, $ConvertMp3, $YtdlpExe, $FfmpegDir, $DataDir, $SongsJsonPath, $PlaylistsJsonPath, $StagingRoot, $State, $FindLyricsDef, $CropCoverDef)
                    $ErrorActionPreference = "Stop"
                    $Utf8 = New-Object System.Text.UTF8Encoding $false
                    Invoke-Expression $FindLyricsDef
                    Invoke-Expression $CropCoverDef

                    function Read-JsonArr([string]$p) {
                        if (-not (Test-Path $p)) { return @() }
                        $raw = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8)
                        if ([string]::IsNullOrWhiteSpace($raw)) { return @() }
                        $obj = $raw | ConvertFrom-Json
                        if ($null -eq $obj) { return @() }
                        return @($obj)
                    }
                    function Write-JsonArr([string]$p, $items) {
                        $arr = @($items)
                        if ($arr.Count -eq 0) { $j = "[]" }
                        else {
                            $j = ConvertTo-Json -InputObject $arr -Depth 6
                            if ($arr.Count -eq 1 -and -not $j.TrimStart().StartsWith("[")) { $j = "[$j]" }
                        }
                        [System.IO.File]::WriteAllText($p, $j, $Utf8)
                    }

                    try {
                        $psi = New-Object System.Diagnostics.ProcessStartInfo
                        $psi.FileName = $YtdlpExe
                        $psi.Arguments = "--flat-playlist --dump-single-json --no-warnings --socket-timeout 20 `"$Url`""
                        $psi.UseShellExecute = $false
                        $psi.CreateNoWindow = $true
                        $psi.RedirectStandardOutput = $true
                        $psi.RedirectStandardError = $true
                        $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
                        $p = [System.Diagnostics.Process]::Start($psi)
                        $listOut = $p.StandardOutput.ReadToEnd()
                        $p.WaitForExit()

                        $plMeta = $null
                        foreach ($line in ($listOut -split "`r?`n")) {
                            $tr = $line.Trim()
                            if ($tr.StartsWith("{") -and $tr.EndsWith("}")) {
                                try { $plMeta = $tr | ConvertFrom-Json; break } catch {}
                            }
                        }
                        if ($null -eq $plMeta -or $null -eq $plMeta.entries -or @($plMeta.entries).Count -eq 0) {
                            throw "Odkaz neobsahuje žádný playlist skladeb."
                        }

                        $entries = @($plMeta.entries)
                        $finalName = if (-not [string]::IsNullOrWhiteSpace($CustomName)) { $CustomName } elseif ($plMeta.title) { ([string]$plMeta.title).Trim() } else { "Stažený playlist" }
                        $State["playlistName"] = $finalName
                        $State["total"] = $entries.Count

                        $plId = "pl_" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + "_" + ([Guid]::NewGuid().ToString("N").Substring(0, 5))
                        $newPl = [PSCustomObject]@{ id = $plId; name = $finalName; songIds = [string[]]@(); createdAt = (Get-Date).ToString("o") }
                        $pls = @(Read-JsonArr $PlaylistsJsonPath) + @($newPl)
                        Write-JsonArr $PlaylistsJsonPath $pls

                        $i = 0
                        foreach ($entry in $entries) {
                            $i++
                            $State["current"] = $i
                            $eTitle = if ($entry.title) { ([string]$entry.title).Trim() } else { "Skladba $i" }
                            $eId = if ($entry.id) { ([string]$entry.id).Trim() } else { "" }
                            $eUrl = if ($entry.url -and ([string]$entry.url).StartsWith("http")) { [string]$entry.url } elseif ($eId) { "https://www.youtube.com/watch?v=$eId" } else { "" }
                            if ([string]::IsNullOrWhiteSpace($eUrl) -or $eTitle -eq "[Deleted video]" -or $eTitle -eq "[Private video]") {
                                $State["skipped"] = [int]$State["skipped"] + 1
                                continue
                            }
                            $State["currentTitle"] = $eTitle

                            # Skip download if matching song with audio already exists
                            $normEntry = ($eTitle.ToLowerInvariant() -replace "[^a-z0-9]+", "")
                            $allSongs = @(Read-JsonArr $SongsJsonPath)
                            $existing = $null
                            if ($normEntry.Length -ge 4) {
                                $existing = $allSongs | Where-Object {
                                    $_.audioFile -and ((($_.title.ToLowerInvariant()) -replace "[^a-z0-9]+", "") -eq $normEntry)
                                } | Select-Object -First 1
                            }
                            if ($existing) {
                                $curPls = @(Read-JsonArr $PlaylistsJsonPath)
                                $tPl = $curPls | Where-Object { $_.id -eq $plId } | Select-Object -First 1
                                if ($tPl -and (@($tPl.songIds) -notcontains $existing.id)) {
                                    $tPl.songIds = [string[]](@($tPl.songIds) + @($existing.id))
                                    Write-JsonArr $PlaylistsJsonPath $curPls
                                }
                                $State["skipped"] = [int]$State["skipped"] + 1
                                continue
                            }

                            $songId = "song_" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + "_" + ([Guid]::NewGuid().ToString("N").Substring(0, 6))
                            $songDir = Join-Path $DataDir $songId
                            New-Item -ItemType Directory -Path $songDir -Force | Out-Null
                            $outTpl = Join-Path $songDir "media.%(ext)s"

                            $argsList = @("--no-playlist", "--no-warnings", "--no-mtime", "--no-part", "--socket-timeout", "20", "--print-json")
                            if ($ConvertMp3 -and $FfmpegDir) {
                                $argsList += @("-x", "--audio-format", "mp3", "--audio-quality", "0")
                            } else {
                                $argsList += @("-f", "`"bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio`"")
                            }
                            $argsList += @("--write-thumbnail", "-o", "`"$outTpl`"")
                            if ($FfmpegDir) { $argsList += @("--ffmpeg-location", "`"$FfmpegDir`"") }
                            $argsList += "`"$eUrl`""

                            $dPsi = New-Object System.Diagnostics.ProcessStartInfo
                            $dPsi.FileName = $YtdlpExe
                            $dPsi.Arguments = ($argsList -join " ")
                            $dPsi.UseShellExecute = $false
                            $dPsi.CreateNoWindow = $true
                            $dPsi.RedirectStandardOutput = $true
                            $dPsi.RedirectStandardError = $true
                            $dPsi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
                            $dp = [System.Diagnostics.Process]::Start($dPsi)
                            $dOut = $dp.StandardOutput.ReadToEnd()
                            $dp.WaitForExit()

                            $meta = $null
                            foreach ($ln in ($dOut -split "`r?`n")) {
                                $tr = $ln.Trim()
                                if ($tr.StartsWith("{") -and $tr.EndsWith("}")) {
                                    try { $meta = $tr | ConvertFrom-Json; break } catch {}
                                }
                            }

                            $aObj = Get-ChildItem $songDir -File | Where-Object { $_.Extension -in @(".mp3", ".m4a", ".opus", ".webm", ".ogg", ".wav", ".flac") } | Select-Object -First 1
                            if (-not $aObj) {
                                Remove-Item -Path $songDir -Recurse -Force -ErrorAction SilentlyContinue
                                $State["failed"] = [int]$State["failed"] + 1
                                continue
                            }
                            $aName = "audio" + $aObj.Extension.ToLowerInvariant()
                            Move-Item -Path $aObj.FullName -Destination (Join-Path $songDir $aName) -Force
                            $audioRel = "/data/$songId/$aName"

                            $coverRel = $null
                            $cObj = Get-ChildItem $songDir -File | Where-Object { $_.Extension -in @(".jpg", ".jpeg", ".png", ".webp") } | Select-Object -First 1
                            if ($cObj) {
                                $sqDest = Join-Path $songDir "cover.jpg"
                                if (Convert-ImageToSquareJpeg $cObj.FullName $sqDest $FfmpegDir) {
                                    $coverRel = "/data/$songId/cover.jpg"
                                } else {
                                    $cName = "cover" + $cObj.Extension.ToLowerInvariant()
                                    Move-Item -Path $cObj.FullName -Destination (Join-Path $songDir $cName) -Force
                                    $coverRel = "/data/$songId/$cName"
                                }
                            }

                            $tTitle = $eTitle; $tArtist = ""; $tAlbum = ""; $tDur = 0
                            if ($meta) {
                                if ($meta.track) { $tTitle = [string]$meta.track }
                                elseif ($meta.title) { $tTitle = [string]$meta.title }
                                if ($meta.artist) { $tArtist = [string]$meta.artist }
                                elseif ($meta.artists -and $meta.artists.Count -gt 0) { $tArtist = [string]$meta.artists[0] }
                                elseif ($meta.uploader) { $tArtist = ([string]$meta.uploader) -replace "\s*-\s*Topic$", "" }
                                if ($meta.album) { $tAlbum = [string]$meta.album }
                                if ($meta.duration) { $tDur = [int][Math]::Round([double]$meta.duration) }
                                if (-not $meta.track -and $tTitle -match "^(.+?)\s+-\s+(.+)$") {
                                    if ([string]::IsNullOrWhiteSpace($tArtist) -or $tArtist -eq $meta.uploader) { $tArtist = $Matches[1].Trim() }
                                    $tTitle = $Matches[2].Trim()
                                }
                                $tTitle = ($tTitle -replace "\s*[\(\[](Official\s*(Music\s*)?Video|Official\s*Audio|Lyric\s*Video|Lyrics|HD|4K)[\)\]]", "").Trim()
                            }

                            $tLyrics = ""
                            if (-not [string]::IsNullOrWhiteSpace($tTitle)) {
                                try {
                                    $fl = Find-SongLyrics -Title $tTitle -Artist $tArtist -Album $tAlbum -Duration $tDur
                                    if ($fl -and -not [string]::IsNullOrWhiteSpace($fl.lyrics)) {
                                        $tLyrics = $fl.lyrics
                                        [System.IO.File]::WriteAllText((Join-Path $songDir "lyrics.txt"), $tLyrics, $Utf8)
                                    }
                                    if ([string]::IsNullOrWhiteSpace($tAlbum) -and $fl -and $fl.albumName) { $tAlbum = $fl.albumName }
                                } catch {}
                            }

                            $newSong = [PSCustomObject]@{
                                id        = $songId
                                title     = $tTitle
                                artist    = $tArtist
                                album     = $tAlbum
                                lyrics    = $tLyrics
                                audioFile = $audioRel
                                coverFile = $coverRel
                                createdAt = (Get-Date).ToString("o")
                            }
                            $curSongs = @($newSong) + @(Read-JsonArr $SongsJsonPath)
                            Write-JsonArr $SongsJsonPath $curSongs

                            $curPls = @(Read-JsonArr $PlaylistsJsonPath)
                            $tPl = $curPls | Where-Object { $_.id -eq $plId } | Select-Object -First 1
                            if ($tPl) {
                                $tPl.songIds = [string[]](@($tPl.songIds) + @($songId))
                                Write-JsonArr $PlaylistsJsonPath $curPls
                            }
                            $State["downloaded"] = [int]$State["downloaded"] + 1
                        }
                        $State["currentTitle"] = "Hotovo"
                        $State["state"] = "done"
                    } catch {
                        $State["error"] = $_.Exception.Message
                        $State["state"] = "error"
                    }
                })
                $fnGetHttp = "function Get-HttpText { " + ${function:Get-HttpText}.ToString() + " }`n"
                $fnCleanT  = "function Get-CleanLyricsTitle { " + ${function:Get-CleanLyricsTitle}.ToString() + " }`n"
                $fnFindLrc = $fnGetHttp + $fnCleanT + "function Find-SongLyrics { " + ${function:Find-SongLyrics}.ToString() + " }"
                $fnCrop    = "function Convert-ImageToSquareJpeg { " + ${function:Convert-ImageToSquareJpeg}.ToString() + " }"

                [void]$psBg.AddArgument($plUrl).AddArgument($customPlName).AddArgument($convertMp3).AddArgument($ytdlpExe).AddArgument($ffmpegDir).AddArgument($DataDir).AddArgument($SongsJsonPath).AddArgument($PlaylistsJsonPath).AddArgument($StagingRoot).AddArgument($PlImportState).AddArgument($fnFindLrc).AddArgument($fnCrop)
                [void]$psBg.BeginInvoke()

                Send-TextResponse $stream 200 ($PlImportState | ConvertTo-Json -Compress)
                continue
            }

            # GET /api/playlist-import-status
            if ($method -eq "GET" -and $path -eq "/api/playlist-import-status") {
                Send-TextResponse $stream 200 ($PlImportState | ConvertTo-Json -Compress)
                continue
            }

            # GET /api/settings
            if ($method -eq "GET" -and $path -eq "/api/settings") {
                $raw = "{}"
                if (Test-Path $SettingsJsonPath) {
                    $raw = [System.IO.File]::ReadAllText($SettingsJsonPath, [System.Text.Encoding]::UTF8)
                    if ([string]::IsNullOrWhiteSpace($raw)) { $raw = "{}" }
                }
                Send-TextResponse $stream 200 $raw
                continue
            }

            # PUT /api/settings (atomic write so settings never corrupt or reset)
            if ($method -eq "PUT" -and $path -eq "/api/settings") {
                $bodyBytes = Read-BodyBytes $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                if ([string]::IsNullOrWhiteSpace($bodyJson)) { $bodyJson = "{}" }
                # Validate JSON before saving
                $null = $bodyJson | ConvertFrom-Json
                $tmpSettings = $SettingsJsonPath + ".tmp"
                [System.IO.File]::WriteAllText($tmpSettings, $bodyJson, $Utf8NoBom)
                Move-Item -Path $tmpSettings -Destination $SettingsJsonPath -Force
                Send-TextResponse $stream 200 $bodyJson
                continue
            }

            # POST /api/translate (fast deduplicated single-batch translation + per-song disk cache)
            if ($method -eq "POST" -and $path -eq "/api/translate") {
                $bodyBytes = Read-BodyBytes $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json

                $targetLang = if ($body.target) { ([string]$body.target).Trim().ToLowerInvariant() } else { "cs" }
                $sourceLang = if ($body.source) { ([string]$body.source).Trim().ToLowerInvariant() } else { "auto" }
                if ($targetLang -notmatch "^[a-z]{2,5}(-[a-z]{2,4})?$") { $targetLang = "cs" }
                if ($sourceLang -notmatch "^(auto|[a-z]{2,5}(-[a-z]{2,4})?)$") { $sourceLang = "auto" }

                $inputLines = @($body.lines | ForEach-Object { [string]$_ })
                if ($inputLines.Count -eq 0) {
                    Send-TextResponse $stream 200 '{"lines":[]}'
                    continue
                }

                # Deduplicate repeated lines (choruses/refrains) so we translate each unique line only once
                $uniqueList = New-Object System.Collections.ArrayList
                $uniqueMap = @{}
                foreach ($line in $inputLines) {
                    $trimmed = $line.Trim()
                    if (-not [string]::IsNullOrWhiteSpace($trimmed) -and -not $uniqueMap.ContainsKey($trimmed)) {
                        $uniqueMap[$trimmed] = $uniqueList.Count
                        [void]$uniqueList.Add($trimmed)
                    }
                }

                [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
                $wc = New-Object System.Net.WebClient
                $wc.Encoding = [System.Text.Encoding]::UTF8
                $apiUrl = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=$sourceLang&tl=$targetLang&dt=t"

                $translateRaw = {
                    param([string]$text)
                    $wc.Headers["Content-Type"] = "application/x-www-form-urlencoded; charset=utf-8"
                    $wc.Headers["User-Agent"] = "Mozilla/5.0"
                    $postData = "q=" + [System.Uri]::EscapeDataString($text)
                    $respRaw = $wc.UploadString($apiUrl, "POST", $postData)
                    $parsed = $respRaw | ConvertFrom-Json
                    $sb = New-Object System.Text.StringBuilder
                    foreach ($seg in $parsed[0]) {
                        if ($null -ne $seg -and $seg.Count -gt 0 -and $null -ne $seg[0]) {
                            [void]$sb.Append([string]$seg[0])
                        }
                    }
                    return $sb.ToString()
                }

                $translateBatchRecursive = $null
                $translateBatchRecursive = {
                    param([string[]]$chunk)
                    if ($chunk.Count -eq 0) { return @() }
                    $joined = ($chunk -join "`n")
                    $trJoined = & $translateRaw $joined
                    $splitRes = @($trJoined -split "`r?`n")
                    if ($splitRes.Count -eq $chunk.Count) {
                        return $splitRes
                    }
                    if ($chunk.Count -eq 1) {
                        return @(($trJoined -replace "`r?`n", " ").Trim())
                    }
                    # Binary split instead of slow per-line fallback
                    $mid = [int][Math]::Floor($chunk.Count / 2)
                    $left = & $translateBatchRecursive @($chunk[0..($mid - 1)])
                    $right = & $translateBatchRecursive @($chunk[$mid..($chunk.Count - 1)])
                    return @($left) + @($right)
                }

                # Pack unique lines into large chunks (~3600 chars -> usually 1 single HTTP request!)
                $translatedUnique = New-Object System.Collections.ArrayList
                $curBatch = New-Object System.Collections.ArrayList
                $curChars = 0
                foreach ($uLine in $uniqueList) {
                    if ($curBatch.Count -gt 0 -and ($curChars + $uLine.Length + 1) -gt 3600) {
                        $resChunk = & $translateBatchRecursive ([string[]]@($curBatch))
                        foreach ($r in $resChunk) { [void]$translatedUnique.Add($r) }
                        $curBatch.Clear()
                        $curChars = 0
                    }
                    [void]$curBatch.Add($uLine)
                    $curChars += $uLine.Length + 1
                }
                if ($curBatch.Count -gt 0) {
                    $resChunk = & $translateBatchRecursive ([string[]]@($curBatch))
                    foreach ($r in $resChunk) { [void]$translatedUnique.Add($r) }
                }
                $wc.Dispose()

                # Reconstruct full line list in original order
                $outLines = New-Object System.Collections.ArrayList
                foreach ($line in $inputLines) {
                    $trimmed = $line.Trim()
                    if ([string]::IsNullOrWhiteSpace($trimmed)) {
                        [void]$outLines.Add("")
                    } else {
                        $uIdx = $uniqueMap[$trimmed]
                        $val = if ($uIdx -lt $translatedUnique.Count) { [string]$translatedUnique[$uIdx] } else { $line }
                        [void]$outLines.Add($val)
                    }
                }

                $finalLines = [string[]]@($outLines)

                $resultObj = [PSCustomObject]@{
                    target = $targetLang
                    lines  = $finalLines
                }
                Send-TextResponse $stream 200 ($resultObj | ConvertTo-Json -Depth 4)
                continue
            }

            # GET /data/{id}/{filename}
            if ($method -eq "GET" -and $path -match "^/data/([a-zA-Z0-9_-]+)/([a-zA-Z0-9._-]+)$") {
                $id = $Matches[1]
                $fileName = $Matches[2]
                $filePath = Join-Path (Join-Path $DataDir $id) $fileName
                Send-FileResponse $stream $req $filePath
                continue
            }

            Send-TextResponse $stream 404 '{"error":"Nenalezeno"}'
        }
        catch {
            $errMsg = $_.Exception.Message -replace '"', '\"'
            try {
                Send-TextResponse $stream 500 "{`"error`":`"$errMsg`"}"
            }
            catch {}
        }
        finally {
            try { $client.Close() } catch {}
        }
    }
}
finally {
    $listener.Stop()
}
