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
$StatsJsonPath = Join-Path $DataDir "stats.json"
$StagingRoot = Join-Path $DataDir "_staging"
$Utf8NoBom = New-Object System.Text.UTF8Encoding $false
$PlImportState = [hashtable]::Synchronized(@{
    state           = "idle"
    playlistName    = ""
    current         = 0
    total           = 0
    currentTitle    = ""
    downloaded      = 0
    skipped         = 0
    failed          = 0
    error           = ""
    cancelRequested = $false
    currentPid      = 0
})

$AutoTagState = [hashtable]::Synchronized(@{
    state           = "idle" # idle | running | paused | done | cancelled | error
    mode            = "missing"
    current         = 0
    total           = 0
    remaining       = 0
    currentTitle    = ""
    updated         = 0
    skipped         = 0
    failed          = 0
    error           = ""
    cancelRequested = $false
    pauseRequested  = $false
})

function Test-JsonProp($obj, [string]$name) {
    return ($null -ne $obj -and $obj.PSObject.Properties.Match($name).Count -gt 0)
}

function ConvertTo-ValidBpm($val) {
    if ($null -eq $val) { return $null }
    $s = ([string]$val).Trim()
    if ([string]::IsNullOrWhiteSpace($s)) { return $null }
    $d = 0.0
    if (-not [double]::TryParse($s, [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$d)) {
        if (-not [double]::TryParse($s, [ref]$d)) { return $null }
    }
    if ($d -le 0) { return $null }
    $i = [int][Math]::Round($d)
    if ($i -lt 40) { $i = 40 }
    if ($i -gt 300) { $i = 300 }
    return $i
}

function Get-BpmBatchStatusPayload($st) {
    $tot = [int]$st["total"]
    $cur = [int]$st["current"]
    $rem = if ($tot -gt $cur) { $tot - $cur } else { 0 }
    return [ordered]@{
        state           = [string]$st["state"]
        mode            = [string]$st["mode"]
        current         = $cur
        total           = $tot
        remaining       = $rem
        currentTitle    = [string]$st["currentTitle"]
        updated         = [int]$st["updated"]
        skipped         = [int]$st["skipped"]
        failed          = [int]$st["failed"]
        error           = [string]$st["error"]
        cancelRequested = [bool]$st["cancelRequested"]
        pauseRequested  = [bool]$st["pauseRequested"]
    }
}

$SyncState = [hashtable]::Synchronized(@{
    enabled             = $false
    pin                 = ""
    tunnelState         = "idle"
    tunnelUrl           = ""
    tunnelProvider      = ""
    tunnelError         = ""
    tunnelPid           = 0
    lastSyncAt          = ""
    lastSyncInfo        = ""
    dataVersion         = 0
    activeTransferUntil = [long]0
})

function Get-RandomSyncPin {
    $rng = New-Object System.Random
    return $rng.Next(100000, 999999).ToString()
}

function Test-PulseFirewallRule([int]$ListenPort) {
    try {
        $out = & netsh advfirewall firewall show rule name="Pulse Sync (TCP $ListenPort)" 2>&1 | Out-String
        if ($LASTEXITCODE -eq 0 -and $out -match "Pulse Sync") { return $true }
    } catch { [void]$_ }
    return $false
}

function Get-LanUrlList([int]$ListenPort) {
    $urls = New-Object System.Collections.Generic.List[string]
    try {
        $ifaces = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()
        $ips = New-Object System.Collections.Generic.List[string]
        foreach ($ni in $ifaces) {
            if ($ni.OperationalStatus -ne [System.Net.NetworkInformation.OperationalStatus]::Up) { continue }
            if ($ni.NetworkInterfaceType -eq [System.Net.NetworkInformation.NetworkInterfaceType]::Loopback) { continue }
            $desc = ($ni.Description + " " + $ni.Name).ToLowerInvariant()
            if ($desc -match "virtualbox|vmware|hyper-v|vethernet|wsl|docker|tap-|tun\b|loopback|radmin|hamachi|zerotier|tailscale|wireguard|nordlynx|openvpn|bluetooth|virtual|npcap") { continue }
            $props = $ni.GetIPProperties()
            foreach ($ua in $props.UnicastAddresses) {
                if ($ua.Address.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork) {
                    $ip = $ua.Address.ToString()
                    if ($ip -and $ip -ne "127.0.0.1" -and -not $ip.StartsWith("169.254.") -and -not $ip.StartsWith("26.")) {
                        if (-not $ips.Contains($ip)) { $ips.Add($ip) }
                    }
                }
            }
        }
        $sorted = @($ips) | Sort-Object {
            if ($_ -like "192.168.*") { 0 }
            elseif ($_ -like "10.*") { 1 }
            elseif ($_ -match "^172\.(1[6-9]|2[0-9]|3[0-1])\.") { 2 }
            else { 3 }
        }
        foreach ($ip in $sorted) {
            $urls.Add("http://${ip}:${ListenPort}")
        }
    } catch { [void]$_ }
    return @($urls)
}

function Close-SyncTunnel {
    $tPid = [int]$SyncState["tunnelPid"]
    if ($tPid -gt 0) {
        try {
            $proc = Get-Process -Id $tPid -ErrorAction SilentlyContinue
            if ($proc -and -not $proc.HasExited) { $proc.Kill() }
        } catch { [void]$_ }
    }
    $SyncState["tunnelPid"] = 0
    $SyncState["tunnelState"] = "idle"
    $SyncState["tunnelUrl"] = ""
    $SyncState["tunnelProvider"] = ""
    $SyncState["tunnelError"] = ""
}

function Open-SyncTunnel([int]$ListenPort) {
    Close-SyncTunnel
    $cfCmd = Get-Command cloudflared -ErrorAction SilentlyContinue
    $cfLocal = Join-Path $RootDir "cloudflared.exe"
    $cfExe = if ($cfCmd) { $cfCmd.Source }
             elseif (Test-Path "C:\ytdlp\cloudflared.exe") { "C:\ytdlp\cloudflared.exe" }
             elseif (Test-Path $cfLocal) { $cfLocal }
             else { $null }
    $sshCmd = Get-Command ssh -ErrorAction SilentlyContinue
    $sshExe = if ($sshCmd) { $sshCmd.Source } elseif (Test-Path "C:\Windows\System32\OpenSSH\ssh.exe") { "C:\Windows\System32\OpenSSH\ssh.exe" } else { $null }

    $SyncState["tunnelState"] = "starting"
    $SyncState["tunnelUrl"] = ""
    $SyncState["tunnelError"] = ""
    $SyncState["tunnelProvider"] = if ($cfExe) { "cloudflared" } else { "stahuji cloudflared..." }

    $cfDestPath = if (Test-Path "C:\ytdlp") { "C:\ytdlp\cloudflared.exe" } else { $cfLocal }

    $psTun = [PowerShell]::Create()
    $psTun.AddScript({
        param($CfExe, $CfDest, $SshExe, $PortNum, $SState)
        try {
            # Auto-download official cloudflared binary if missing (much more reliable than free SSH tunnels)
            if (-not $CfExe) {
                try {
                    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
                    $SState["tunnelProvider"] = "stahuji cloudflared..."
                    $tmpCf = $CfDest + ".part"
                    $wc = New-Object System.Net.WebClient
                    $wc.Headers.Add("User-Agent", "PulseMusicPlayer/3.2")
                    $wc.DownloadFile("https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe", $tmpCf)
                    $wc.Dispose()
                    if ((Test-Path $tmpCf) -and (Get-Item $tmpCf).Length -gt 5000000) {
                        Move-Item -Path $tmpCf -Destination $CfDest -Force
                        $CfExe = $CfDest
                    } else {
                        Remove-Item -Force -ErrorAction SilentlyContinue $tmpCf
                    }
                } catch {
                    Remove-Item -Force -ErrorAction SilentlyContinue ($CfDest + ".part")
                }
            }

            if (-not $CfExe -and -not $SshExe) {
                $SState["tunnelState"] = "error"
                $SState["tunnelError"] = "Nepodařilo se stáhnout cloudflared a nenalezen ssh.exe."
                return
            }

            $SState["tunnelProvider"] = if ($CfExe) { "cloudflared" } else { "localhost.run" }
            $psi = New-Object System.Diagnostics.ProcessStartInfo
            $psi.UseShellExecute = $false
            $psi.CreateNoWindow = $true
            $psi.RedirectStandardOutput = $true
            $psi.RedirectStandardError = $true
            $psi.RedirectStandardInput = $true
            if ($CfExe) {
                $psi.FileName = $CfExe
                $psi.Arguments = "tunnel --url http://127.0.0.1:$PortNum --no-autoupdate --protocol http2"
            } else {
                $psi.FileName = $SshExe
                $psi.Arguments = "-o StrictHostKeyChecking=no -o UserKnownHostsFile=NUL -o ServerAliveInterval=25 -o ExitOnForwardFailure=yes -T -R 80:127.0.0.1:$PortNum nokey@localhost.run"
            }
            $proc = [System.Diagnostics.Process]::Start($psi)
            $SState["tunnelPid"] = $proc.Id

            # Drain BOTH stdout and stderr asynchronously so pipes NEVER deadlock
            $urlFound = $false
            $lastErr = ""
            $outTask = $proc.StandardOutput.ReadLineAsync()
            $errTask = $proc.StandardError.ReadLineAsync()

            while ($true) {
                $activeTasks = New-Object System.Collections.Generic.List[System.Threading.Tasks.Task]
                if ($null -ne $outTask) { [void]$activeTasks.Add($outTask) }
                if ($null -ne $errTask) { [void]$activeTasks.Add($errTask) }
                if ($activeTasks.Count -eq 0) { break }

                $idx = [System.Threading.Tasks.Task]::WaitAny($activeTasks.ToArray(), 500)
                if ($idx -lt 0) {
                    if ($proc.HasExited) { break }
                    continue
                }

                $lines = New-Object System.Collections.Generic.List[string]
                if ($null -ne $outTask -and $outTask.IsCompleted) {
                    $l = try { $outTask.Result } catch { $null }
                    if ($null -ne $l) { [void]$lines.Add($l); $outTask = $proc.StandardOutput.ReadLineAsync() } else { $outTask = $null }
                }
                if ($null -ne $errTask -and $errTask.IsCompleted) {
                    $l = try { $errTask.Result } catch { $null }
                    if ($null -ne $l) { [void]$lines.Add($l); $errTask = $proc.StandardError.ReadLineAsync() } else { $errTask = $null }
                }

                foreach ($rawLine in $lines) {
                    # Strip ANSI escape codes before regex matching
                    $clean = [regex]::Replace($rawLine, "\x1B\[[0-9;]*[a-zA-Z]", "")
                    if ($clean -match "(?i)error|failed|denied|refused" -and $clean.Length -lt 220) {
                        $lastErr = $clean.Trim()
                    }
                    if (-not $urlFound) {
                        if ($CfExe -and $clean -match "(https://[a-zA-Z0-9-]+\.trycloudflare\.com)") {
                            $SState["tunnelUrl"] = $Matches[1].TrimEnd("/")
                            $SState["tunnelState"] = "running"
                            $urlFound = $true
                        } elseif (-not $CfExe -and $clean -match "(https://[a-zA-Z0-9.-]+\.(?:lhr\.life|localhost\.run))") {
                            $cand = $Matches[1].TrimEnd("/")
                            if ($cand -notmatch "admin\.localhost\.run|localhost\.run$") {
                                $SState["tunnelUrl"] = $cand
                                $SState["tunnelState"] = "running"
                                $urlFound = $true
                            }
                        }
                    }
                }
            }
            if ($SState["tunnelPid"] -eq $proc.Id) {
                $SState["tunnelPid"] = 0
                if (-not $urlFound -and $SState["tunnelState"] -eq "starting") {
                    $SState["tunnelState"] = "error"
                    $SState["tunnelError"] = if ($lastErr) { "Tunel selhal: $lastErr" } else { "Tunel se nepodařilo navázat (zkontroluj internet nebo firewall)." }
                } elseif ($SState["tunnelState"] -eq "running") {
                    $SState["tunnelState"] = "idle"
                    $SState["tunnelUrl"] = ""
                }
            }
        } catch {
            $SState["tunnelState"] = "error"
            $SState["tunnelError"] = $_.Exception.Message
            $SState["tunnelPid"] = 0
        }
    })
    [void]$psTun.AddArgument($cfExe).AddArgument($cfDestPath).AddArgument($sshExe).AddArgument($ListenPort).AddArgument($SyncState)
    [void]$psTun.BeginInvoke()
}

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
        } catch { [void]$_ }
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
    } catch { [void]$_ }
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
if (-not (Test-Path $StatsJsonPath)) {
    [System.IO.File]::WriteAllText($StatsJsonPath, "{}", $Utf8NoBom)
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
        204 { return "No Content" }
        206 { return "Partial Content" }
        304 { return "Not Modified" }
        400 { return "Bad Request" }
        401 { return "Unauthorized" }
        403 { return "Forbidden" }
        404 { return "Not Found" }
        416 { return "Range Not Satisfiable" }
        500 { return "Internal Server Error" }
        default { return "OK" }
    }
}

$script:JsonTextCache = @{}

function Get-CachedJsonText([string]$Path, [string]$DefaultJson = "[]") {
    $fi = [System.IO.FileInfo]::new($Path)
    if (-not $fi.Exists) { return $DefaultJson }
    $ticks = $fi.LastWriteTimeUtc.Ticks
    $len = $fi.Length
    $entry = $script:JsonTextCache[$Path]
    if ($null -ne $entry -and $entry.Ticks -eq $ticks -and $entry.Length -eq $len) {
        return $entry.Raw
    }
    $raw = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
    if ([string]::IsNullOrWhiteSpace($raw)) { $raw = $DefaultJson }
    $script:JsonTextCache[$Path] = @{ Ticks = $ticks; Length = $len; Raw = $raw; Count = -1 }
    return $raw
}

function Save-CachedJsonText([string]$Path, [string]$Json, [int]$Count = -1) {
    $fi = [System.IO.FileInfo]::new($Path)
    if ($fi.Exists) {
        $script:JsonTextCache[$Path] = @{ Ticks = $fi.LastWriteTimeUtc.Ticks; Length = $fi.Length; Raw = $Json; Count = $Count }
    }
    else {
        $script:JsonTextCache.Remove($Path)
    }
}

function Get-CachedJsonArrayCount([string]$Path) {
    $raw = Get-CachedJsonText $Path "[]"
    $entry = $script:JsonTextCache[$Path]
    if ($null -ne $entry -and $entry.Count -ge 0) { return $entry.Count }
    if ($raw.Trim() -eq "[]") {
        if ($null -ne $entry) { $entry.Count = 0 }
        return 0
    }
    $parsed = $raw | ConvertFrom-Json
    $cnt = if ($null -eq $parsed) { 0 } else { @($parsed).Count }
    if ($null -ne $entry) { $entry.Count = $cnt }
    return $cnt
}

function Read-SongList {
    $raw = Get-CachedJsonText $SongsJsonPath "[]"
    if ([string]::IsNullOrWhiteSpace($raw) -or $raw.Trim() -eq "[]") { return @() }
    $parsed = $raw | ConvertFrom-Json
    if ($null -eq $parsed) { return @() }
    $arr = @($parsed)
    $entry = $script:JsonTextCache[$SongsJsonPath]
    if ($null -ne $entry) { $entry.Count = $arr.Count }
    return $arr
}

function Merge-LyricVersions($song, $incoming) {
    $items = @{}
    foreach ($v in (@($song.lyricVersions) + @($incoming))) {
        if (!$v -or $v.id -notmatch '^[a-zA-Z0-9_-]{1,64}$') { continue }
        $old = $items[$v.id]
        $stamp = [long]$v.updatedAt
        if ($old -and ([long]$old.updatedAt -gt $stamp -or ([long]$old.updatedAt -eq $stamp -and !$v.deleted))) { continue }
        if ($v.deleted -eq $true) {
            $items[$v.id] = [PSCustomObject]@{ id=[string]$v.id; updatedAt=$stamp; deleted=$true }
        } elseif ($v.label -and $v.text -and $v.label.Length -le 64 -and $v.text.Length -le 100000) {
            $items[$v.id] = [PSCustomObject]@{ id=[string]$v.id; updatedAt=$stamp; label=[string]$v.label; text=[string]$v.text }
        }
    }
    $song | Add-Member -NotePropertyName lyricVersions -NotePropertyValue @($items.Values | Sort-Object id) -Force
}

function Write-SongList($Songs) {
    $arr = @($Songs)
    if ($arr.Count -eq 0) {
        $json = "[]"
    }
    else {
        $json = ConvertTo-Json -InputObject $arr -Depth 10 -Compress
        if ($arr.Count -eq 1 -and -not $json.TrimStart().StartsWith("[")) {
            $json = "[$json]"
        }
    }
    $tmp = $SongsJsonPath + ".tmp"
    [System.IO.File]::WriteAllText($tmp, $json, $Utf8NoBom)
    Move-Item -Path $tmp -Destination $SongsJsonPath -Force
    Save-CachedJsonText $SongsJsonPath $json $arr.Count
}

function Read-PlaylistList {
    $raw = Get-CachedJsonText $PlaylistsJsonPath "[]"
    if ([string]::IsNullOrWhiteSpace($raw) -or $raw.Trim() -eq "[]") { return @() }
    $parsed = $raw | ConvertFrom-Json
    if ($null -eq $parsed) { return @() }
    $arr = @($parsed)
    $entry = $script:JsonTextCache[$PlaylistsJsonPath]
    if ($null -ne $entry) { $entry.Count = $arr.Count }
    return $arr
}

function Write-PlaylistList($Playlists) {
    $arr = @($Playlists)
    if ($arr.Count -eq 0) {
        $json = "[]"
    }
    else {
        $json = ConvertTo-Json -InputObject $arr -Depth 10 -Compress
        if ($arr.Count -eq 1 -and -not $json.TrimStart().StartsWith("[")) {
            $json = "[$json]"
        }
    }
    $tmp = $PlaylistsJsonPath + ".tmp"
    [System.IO.File]::WriteAllText($tmp, $json, $Utf8NoBom)
    Move-Item -Path $tmp -Destination $PlaylistsJsonPath -Force
    Save-CachedJsonText $PlaylistsJsonPath $json $arr.Count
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
    $queryStr = if ($qIdx -ge 0) { $rawTarget.Substring($qIdx + 1) } else { "" }
    $queryMap = @{}
    if (-not [string]::IsNullOrWhiteSpace($queryStr)) {
        foreach ($pair in ($queryStr -split "&")) {
            $eq = $pair.IndexOf("=")
            if ($eq -gt 0) {
                $qk = [System.Uri]::UnescapeDataString($pair.Substring(0, $eq)).ToLowerInvariant()
                $qv = [System.Uri]::UnescapeDataString($pair.Substring($eq + 1))
                $queryMap[$qk] = $qv
            }
        }
    }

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
        Query         = $queryMap
        Headers       = $headers
        ContentLength = $contentLength
        InitialBody   = $initialBody
    }
}

function Read-ChunkedToStream($Stream, $Req, [System.IO.Stream]$Dest) {
    $buf = New-Object System.Collections.Generic.List[byte]
    if ($Req.InitialBody.Length -gt 0) { $buf.AddRange($Req.InitialBody) }
    $tmp = New-Object byte[] 65536

    $ensureBytes = {
        param([int]$Need)
        while ($buf.Count -lt $Need) {
            $r = $Stream.Read($tmp, 0, $tmp.Length)
            if ($r -le 0) { return $false }
            if ($r -eq $tmp.Length) { $buf.AddRange($tmp) }
            else {
                $slice = New-Object byte[] $r
                [Array]::Copy($tmp, 0, $slice, 0, $r)
                $buf.AddRange($slice)
            }
        }
        return $true
    }

    while ($true) {
        # Find CRLF for chunk size line
        $crlfIdx = -1
        while ($crlfIdx -lt 0) {
            for ($i = 0; $i -lt ($buf.Count - 1); $i++) {
                if ($buf[$i] -eq 13 -and $buf[$i + 1] -eq 10) { $crlfIdx = $i; break }
            }
            if ($crlfIdx -lt 0) {
                $r = $Stream.Read($tmp, 0, $tmp.Length)
                if ($r -le 0) { return }
                $slice = New-Object byte[] $r
                [Array]::Copy($tmp, 0, $slice, 0, $r)
                $buf.AddRange($slice)
            }
        }
        $sizeBytes = New-Object byte[] $crlfIdx
        $buf.CopyTo(0, $sizeBytes, 0, $crlfIdx)
        $buf.RemoveRange(0, $crlfIdx + 2)
        $sizeStr = ([System.Text.Encoding]::ASCII.GetString($sizeBytes) -split ";")[0].Trim()
        if ([string]::IsNullOrWhiteSpace($sizeStr)) { continue }
        $chunkSize = 0
        try { $chunkSize = [Convert]::ToInt32($sizeStr, 16) } catch { return }
        if ($chunkSize -le 0) { return }

        # Copy chunkSize bytes + trailing CRLF
        if (-not (& $ensureBytes ($chunkSize + 2))) {
            $avail = [Math]::Min($chunkSize, $buf.Count)
            if ($avail -gt 0) {
                $data = New-Object byte[] $avail
                $buf.CopyTo(0, $data, 0, $avail)
                $Dest.Write($data, 0, $avail)
            }
            return
        }
        $data = New-Object byte[] $chunkSize
        $buf.CopyTo(0, $data, 0, $chunkSize)
        $Dest.Write($data, 0, $chunkSize)
        $buf.RemoveRange(0, $chunkSize + 2)
    }
}

function Read-BodyBuffer($Stream, $Req) {
    $isChunked = $Req.Headers.ContainsKey("transfer-encoding") -and ($Req.Headers["transfer-encoding"] -match "chunked")
    if ($isChunked) {
        $ms = New-Object System.IO.MemoryStream
        try {
            Read-ChunkedToStream $Stream $Req $ms
            return $ms.ToArray()
        } finally { $ms.Dispose() }
    }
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
    $isChunked = $Req.Headers.ContainsKey("transfer-encoding") -and ($Req.Headers["transfer-encoding"] -match "chunked")
    $total = $Req.ContentLength
    $fs = [System.IO.File]::Create($DestPath)
    try {
        if ($isChunked) {
            Read-ChunkedToStream $Stream $Req $fs
            return
        }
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

function Save-BodyToFileAtomic($Stream, $Req, [string]$DestPath) {
    $isChunked = $Req.Headers.ContainsKey("transfer-encoding") -and ($Req.Headers["transfer-encoding"] -match "chunked")
    $total = [long]$Req.ContentLength
    $tmpPath = "$DestPath.sync.tmp"
    $ok = $false
    $written = [long]0
    try {
        $fs = [System.IO.File]::Create($tmpPath)
        try {
            if ($isChunked) {
                $ms = New-Object System.IO.MemoryStream
                try {
                    Read-ChunkedToStream $Stream $Req $ms
                    $bytes = $ms.ToArray()
                    $fs.Write($bytes, 0, $bytes.Length)
                    $written = [long]$bytes.Length
                } finally { $ms.Dispose() }
                $ok = ($written -gt 0)
            } else {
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
                $ok = ($total -gt 0 -and $written -eq $total)
            }
        } finally {
            $fs.Close()
        }
        if ($ok) {
            Move-Item -Path $tmpPath -Destination $DestPath -Force
            return [PSCustomObject]@{ ok = $true; written = $written; expected = $total }
        }
    } catch {
        [void]$_
    }
    if (Test-Path $tmpPath) { Remove-Item -Path $tmpPath -Force -ErrorAction SilentlyContinue }
    return [PSCustomObject]@{ ok = $false; written = $written; expected = $total }
}

function Send-TextResponse($Stream, [int]$StatusCode, [string]$Body, [string]$ContentType = "application/json; charset=utf-8") {
    $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($Body)
    $statusText = Get-StatusText $StatusCode
    $header = "HTTP/1.1 $StatusCode $statusText`r`n" +
    "Content-Type: $ContentType`r`n" +
    "Content-Length: $($bodyBytes.Length)`r`n" +
    "Access-Control-Allow-Origin: *`r`n" +
    "Access-Control-Allow-Headers: Content-Type, X-Sync-Pin, X-Filename`r`n" +
    "Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS`r`n" +
    "Cache-Control: no-cache`r`n" +
    "Connection: close`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    if ($bodyBytes.Length -gt 0) {
        $Stream.Write($bodyBytes, 0, $bodyBytes.Length)
    }
    $Stream.Flush()
}

function Send-FileResponse($Stream, $Req, [string]$FilePath, [int]$WriteTimeoutMs = 5000) {
    $fileInfo = [System.IO.FileInfo]::new($FilePath)
    if (-not $fileInfo.Exists) {
        Send-TextResponse $Stream 404 '{"error":"Soubor nenalezen"}'
        return
    }

    $totalLength = $fileInfo.Length
    $mime = Get-MimeType $FilePath
    $etag = '"' + $totalLength + '-' + $fileInfo.LastWriteTimeUtc.Ticks + '"'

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

    if (-not $isRange -and $Req.Headers.ContainsKey("if-none-match") -and $Req.Headers["if-none-match"].Trim() -eq $etag) {
        $cc = if ($mime.StartsWith("image/")) { "public, max-age=31536000, immutable" } elseif ($mime.StartsWith("audio/")) { "private, max-age=3600" } else { "no-cache" }
        $h304 = "HTTP/1.1 304 Not Modified`r`nETag: $etag`r`nCache-Control: $cc`r`nConnection: close`r`n`r`n"
        $b304 = [System.Text.Encoding]::ASCII.GetBytes($h304)
        $Stream.Write($b304, 0, $b304.Length)
        $Stream.Flush()
        return
    }

    $Stream.WriteTimeout = $WriteTimeoutMs

    $chunkLength = $end - $start + 1
    $statusCode = if ($isRange) { 206 } else { 200 }
    $statusText = Get-StatusText $statusCode
    $header = "HTTP/1.1 $statusCode $statusText`r`n" +
    "Content-Type: $mime`r`n" +
    "Accept-Ranges: bytes`r`n" +
    "Content-Length: $chunkLength`r`n" +
    "ETag: $etag`r`n"
    if ($mime.StartsWith("image/")) {
        $header += "Cache-Control: public, max-age=31536000, immutable`r`n"
    }
    elseif ($mime.StartsWith("audio/")) {
        $header += "Cache-Control: private, max-age=3600`r`n"
    }
    elseif ($mime.StartsWith("text/") -or $mime.StartsWith("application/javascript")) {
        $header += "Cache-Control: no-cache`r`n"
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
        [void]$_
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
                elseif ($k -ieq "User-Agent") { $req.UserAgent = [string]$ExtraHeaders[$k] }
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

function Find-SongLyric([string]$Title, [string]$Artist = "", [string]$Album = "", [int]$Duration = 0) {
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
            try { $lrcFound = $lrcRaw | ConvertFrom-Json } catch { [void]$_ }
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
                catch { [void]$_ }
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
        catch { [void]$_ }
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
        catch { [void]$_ }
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
                catch { [void]$_ }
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

function Test-SpotifyUrl([string]$RawUrl) {
    if ([string]::IsNullOrWhiteSpace($RawUrl)) { return $false }
    $u = $RawUrl.Trim().ToLowerInvariant()
    return ($u.Contains("open.spotify.com") -or $u.Contains("play.spotify.com") -or $u.Contains("spotify.link/") -or $u.Contains("spotify.app.link/") -or $u.StartsWith("spotify:"))
}

function Resolve-SpotifyEntity([string]$RawUrl) {
    $trimmed = $RawUrl.Trim()
    if ($trimmed -match "^spotify:(track|playlist|album):([a-zA-Z0-9]+)$") {
        return [PSCustomObject]@{ type = $Matches[1].ToLowerInvariant(); id = $Matches[2] }
    }
    $cur = $trimmed
    if ($cur -match "spotify\.(app\.)?link") {
        for ($hop = 0; $hop -lt 5; $hop++) {
            try {
                $r = [System.Net.HttpWebRequest]::Create($cur)
                $r.Method = "GET"
                $r.AllowAutoRedirect = $false
                $r.Timeout = 7000
                $r.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
                $resp = $r.GetResponse()
                $code = [int]$resp.StatusCode
                $loc = $resp.Headers["Location"]
                $resp.Close()
                if ($code -ge 300 -and $code -lt 400 -and -not [string]::IsNullOrWhiteSpace($loc)) {
                    $cur = if ($loc.StartsWith("http")) { $loc } else { ([System.Uri]::new([System.Uri]::new($cur), $loc)).AbsoluteUri }
                } else { break }
            } catch { break }
        }
    }
    if ($cur -match "open\.spotify\.com/(?:intl-[a-z0-9-]+/)?(?:embed/)?(track|playlist|album)/([a-zA-Z0-9]+)") {
        return [PSCustomObject]@{ type = $Matches[1].ToLowerInvariant(); id = $Matches[2] }
    }
    if ($cur -match "play\.spotify\.com/(track|playlist|album)/([a-zA-Z0-9]+)") {
        return [PSCustomObject]@{ type = $Matches[1].ToLowerInvariant(); id = $Matches[2] }
    }
    return $null
}

function Get-SpotifyEmbedEntity([string]$Type, [string]$Id) {
    $hdrs = @{
        "User-Agent"      = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        "Accept-Language" = "en-US,en;q=0.9"
    }
    $html = Get-HttpText "https://open.spotify.com/embed/$Type/$Id" $hdrs 10000
    if ([string]::IsNullOrWhiteSpace($html)) { return $null }
    $m = [regex]::Match($html, '<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>', [System.Text.RegularExpressions.RegexOptions]::Singleline -bor [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    if (-not $m.Success) { return $null }
    try {
        $root = $m.Groups[1].Value | ConvertFrom-Json
        return $root.props.pageProps.state.data.entity
    } catch { return $null }
}

function Get-SpotifyBestCover($Entity) {
    if ($null -eq $Entity) { return "" }
    $bestUrl = ""
    $bestW = -1
    try {
        $imgs = $Entity.visualIdentity.image
        if ($imgs) {
            foreach ($im in @($imgs)) {
                $w = if ($im.maxWidth) { [int]$im.maxWidth } elseif ($im.width) { [int]$im.width } else { 0 }
                if ($im.url -and $w -ge $bestW) { $bestW = $w; $bestUrl = [string]$im.url }
            }
        }
    } catch { [void]$_ }
    if (-not [string]::IsNullOrWhiteSpace($bestUrl)) { return $bestUrl }
    try {
        $sources = $Entity.coverArt.sources
        if (-not $sources) { $sources = $Entity.albumOfTrack.coverArt.sources }
        if ($sources) {
            foreach ($s in @($sources)) {
                $w = if ($s.width) { [int]$s.width } else { 0 }
                if ($s.url -and $w -ge $bestW) { $bestW = $w; $bestUrl = [string]$s.url }
            }
        }
    } catch { [void]$_ }
    return $bestUrl
}

function Get-SpotifyTrackMeta([string]$TrackId) {
    $entity = Get-SpotifyEmbedEntity "track" $TrackId
    if ($entity) {
        $tTitle = if ($entity.name) { ([string]$entity.name).Trim() } elseif ($entity.title) { ([string]$entity.title).Trim() } else { "" }
        $aNames = New-Object System.Collections.Generic.List[string]
        if ($entity.artists) {
            foreach ($a in @($entity.artists)) {
                if ($a.name) { $aNames.Add(([string]$a.name).Trim()) }
            }
        }
        $tArtist = if ($aNames.Count -gt 0) { $aNames -join ", " } elseif ($entity.subtitle) { (([string]$entity.subtitle) -replace "\u00A0", " ").Trim() } else { "" }
        $tDur = if ($entity.duration) { [int][Math]::Floor([double]$entity.duration / 1000.0) } else { 0 }
        $tCover = Get-SpotifyBestCover $entity
        if (-not [string]::IsNullOrWhiteSpace($tTitle)) {
            return [PSCustomObject]@{ title = $tTitle; artist = $tArtist; album = ""; coverUrl = $tCover; duration = $tDur; trackId = $TrackId }
        }
    }
    $trackUrl = "https://open.spotify.com/track/$TrackId"
    $oRaw = Get-HttpText ("https://open.spotify.com/oembed?url=" + [System.Uri]::EscapeDataString($trackUrl)) $null 8000
    if ($oRaw) {
        try {
            $o = $oRaw | ConvertFrom-Json
            if ($o.title) {
                return [PSCustomObject]@{ title = ([string]$o.title).Trim(); artist = ""; album = ""; coverUrl = ([string]$o.thumbnail_url).Trim(); duration = 0; trackId = $TrackId }
            }
        } catch { [void]$_ }
    }
    return $null
}

function Get-SpotifyCollectionMeta([string]$Type, [string]$Id) {
    $entity = Get-SpotifyEmbedEntity $Type $Id
    if ($null -eq $entity -or $null -eq $entity.trackList) { return $null }
    $colName = if ($entity.name) { ([string]$entity.name).Trim() } elseif ($entity.title) { ([string]$entity.title).Trim() } else { if ($Type -eq "album") { "Spotify album" } else { "Spotify playlist" } }
    $colCover = Get-SpotifyBestCover $entity
    $albName = if ($Type -eq "album") { $colName } else { "" }
    $tracks = New-Object System.Collections.Generic.List[object]
    foreach ($it in @($entity.trackList)) {
        $tt = if ($it.title) { ([string]$it.title).Trim() } elseif ($it.name) { ([string]$it.name).Trim() } else { "" }
        if ([string]::IsNullOrWhiteSpace($tt)) { continue }
        $ta = if ($it.subtitle) { (([string]$it.subtitle) -replace "\u00A0", " ").Trim() } else { "" }
        $td = if ($it.duration) { [int][Math]::Floor([double]$it.duration / 1000.0) } else { 0 }
        $tid = ""
        if ($it.uri -and ([string]$it.uri) -match "spotify:track:([a-zA-Z0-9]+)") { $tid = $Matches[1] }
        $tracks.Add([PSCustomObject]@{
            title    = $tt
            artist   = $ta
            album    = $albName
            coverUrl = if ($Type -eq "album") { $colCover } else { "" }
            duration = $td
            trackId  = $tid
        })
    }
    if ($tracks.Count -eq 0) { return $null }
    return [PSCustomObject]@{ name = $colName; coverUrl = $colCover; tracks = @($tracks) }
}

function Save-ImageUrlToSquareJpeg([string]$ImageUrl, [string]$DestPath, [string]$FfmpegDir = $null) {
    if ([string]::IsNullOrWhiteSpace($ImageUrl)) { return $false }
    $tmpRaw = Join-Path (Split-Path -Parent $DestPath) ("sp_cover_" + [Guid]::NewGuid().ToString("N").Substring(0, 6) + ".img")
    try {
        $wc = New-Object System.Net.WebClient
        $wc.Headers.Add("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Pulse/2.1")
        $wc.DownloadFile($ImageUrl, $tmpRaw)
        $wc.Dispose()
        $ok = Convert-ImageToSquareJpeg $tmpRaw $DestPath $FfmpegDir
        if (Test-Path $tmpRaw) { Remove-Item -Path $tmpRaw -Force -ErrorAction SilentlyContinue }
        return $ok
    } catch {
        if (Test-Path $tmpRaw) { Remove-Item -Path $tmpRaw -Force -ErrorAction SilentlyContinue }
        return $false
    }
}

function Test-SunoUrl([string]$RawUrl) {
    if ([string]::IsNullOrWhiteSpace($RawUrl)) { return $false }
    $u = $RawUrl.Trim()
    return ($u -match "(?i)^(?:https?://)?(?:www\.|app\.)?suno\.(?:com|ai)/(?:song|s)/[a-zA-Z0-9_-]+" -or $u -match "(?i)^https?://cdn[0-9]*\.suno\.ai/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
}

function Resolve-SunoRedirectUrl([string]$RawUrl) {
    $cur = $RawUrl.Trim()
    if ($cur -notmatch "^https?://") { $cur = "https://$cur" }
    for ($hop = 0; $hop -lt 6; $hop++) {
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            $r = [System.Net.HttpWebRequest]::Create($cur)
            $r.Method = "GET"
            $r.AllowAutoRedirect = $false
            $r.Timeout = 8000
            $r.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
            $resp = $r.GetResponse()
            $code = [int]$resp.StatusCode
            $loc = $resp.Headers["Location"]
            $resp.Close()
            if ($code -ge 300 -and $code -lt 400 -and -not [string]::IsNullOrWhiteSpace($loc)) {
                $cur = if ($loc.StartsWith("http")) { $loc } else { ([System.Uri]::new([System.Uri]::new($cur), $loc)).AbsoluteUri }
            } else { break }
        } catch [System.Net.WebException] {
            try {
                $errResp = $_.Exception.Response
                if ($errResp) {
                    $code = [int]$errResp.StatusCode
                    $loc = $errResp.Headers["Location"]
                    $errResp.Close()
                    if ($code -ge 300 -and $code -lt 400 -and -not [string]::IsNullOrWhiteSpace($loc)) {
                        $cur = if ($loc.StartsWith("http")) { $loc } else { ([System.Uri]::new([System.Uri]::new($cur), $loc)).AbsoluteUri }
                        continue
                    }
                }
            } catch { [void]$_ }
            break
        } catch { break }
    }
    return $cur
}

function ConvertFrom-EscapedJsonString([string]$RawInner) {
    if ([string]::IsNullOrEmpty($RawInner)) { return "" }
    try {
        $parsed = ("`"$RawInner`"") | ConvertFrom-Json
        return [string]$parsed
    } catch {
        return ($RawInner -replace '\\n', "`n" -replace '\\r', "" -replace '\\t', "`t" -replace '\\"', '"' -replace '\\\\', '\')
    }
}

function Get-JsonObjectAt([string]$Text, [int]$StartIdx) {
    if ($StartIdx -lt 0 -or $StartIdx -ge $Text.Length -or $Text[$StartIdx] -ne '{') { return $null }
    $depth = 0
    $inStr = $false
    $esc = $false
    $limit = [Math]::Min($Text.Length, $StartIdx + 80000)
    for ($i = $StartIdx; $i -lt $limit; $i++) {
        $ch = $Text[$i]
        if ($inStr) {
            if ($esc) { $esc = $false }
            elseif ($ch -eq '\') { $esc = $true }
            elseif ($ch -eq '"') { $inStr = $false }
        } else {
            if ($ch -eq '"') { $inStr = $true }
            elseif ($ch -eq '{') { $depth++ }
            elseif ($ch -eq '}') {
                $depth--
                if ($depth -eq 0) {
                    return $Text.Substring($StartIdx, $i - $StartIdx + 1)
                }
            }
        }
    }
    return $null
}

function Get-HtmlMetaContent([string]$Html, [string]$Key) {
    if ([string]::IsNullOrWhiteSpace($Html)) { return "" }
    $ek = [regex]::Escape($Key)
    $m1 = [regex]::Match($Html, '<meta[^>]+(?:property|name)=["'']' + $ek + '["''][^>]+content=["'']([^"'']*)["'']', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    if ($m1.Success) { return [System.Net.WebUtility]::HtmlDecode($m1.Groups[1].Value).Trim() }
    $m2 = [regex]::Match($Html, '<meta[^>]+content=["'']([^"'']*)["''][^>]+(?:property|name)=["'']' + $ek + '["'']', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
    if ($m2.Success) { return [System.Net.WebUtility]::HtmlDecode($m2.Groups[1].Value).Trim() }
    return ""
}

function Format-SunoLyric([string]$RawLyrics) {
    if ([string]::IsNullOrWhiteSpace($RawLyrics)) { return "" }
    $t = $RawLyrics.Trim()
    if ($t -eq '$undefined' -or $t -match '^\$[a-zA-Z0-9]+$') { return "" }
    $t = $t -replace "`r`n", "`n" -replace "`r", "`n"
    $t = $t -replace "`n{3,}", "`n`n"
    return $t.Trim()
}

function Get-SunoTrackMeta([string]$RawUrl) {
    $resolvedUrl = Resolve-SunoRedirectUrl $RawUrl
    $uuid = ""
    if ($resolvedUrl -match "([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})") {
        $uuid = $Matches[1].ToLowerInvariant()
    }

    $title = ""
    $artist = ""
    $audioUrl = ""
    $coverLargeUrl = ""
    $coverUrl = ""
    $lyrics = ""
    $duration = 0
    $isInstrumental = $false

    $ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

    # Layer 1: Public Suno clip API
    if (-not [string]::IsNullOrWhiteSpace($uuid)) {
        $apiUrls = @(
            "https://studio-api.prod.suno.com/api/clip/$uuid",
            "https://studio-api.suno.ai/api/clip/$uuid"
        )
        $apiHdrs = @{
            "User-Agent" = $ua
            "Accept"     = "application/json, text/plain, */*"
            "Referer"    = "https://suno.com/"
        }
        foreach ($apiUrl in $apiUrls) {
            $rawJson = Get-HttpText $apiUrl $apiHdrs 7000
            if ([string]::IsNullOrWhiteSpace($rawJson)) { continue }
            try {
                $clip = $rawJson | ConvertFrom-Json
                if ($clip) {
                    if ($clip.title) { $title = ([string]$clip.title).Trim() }
                    if ($clip.display_name) { $artist = ([string]$clip.display_name).Trim() }
                    elseif ($clip.handle) { $artist = ([string]$clip.handle).Trim().TrimStart("@") }
                    if ($clip.audio_url) {
                        $candAu = ([string]$clip.audio_url).Trim()
                        if ($candAu -notmatch "/api/forbidden") { $audioUrl = $candAu }
                    }
                    if ($clip.image_large_url) { $coverLargeUrl = ([string]$clip.image_large_url).Trim() }
                    if ($clip.image_url) { $coverUrl = ([string]$clip.image_url).Trim() }
                    if ($clip.metadata) {
                        if ($null -ne $clip.metadata.make_instrumental) { $isInstrumental = [bool]$clip.metadata.make_instrumental }
                        if ($clip.metadata.prompt -and -not $isInstrumental) {
                            $lyrics = Format-SunoLyric ([string]$clip.metadata.prompt)
                        } elseif ($clip.metadata.lyrics -and -not $isInstrumental) {
                            $lyrics = Format-SunoLyric ([string]$clip.metadata.lyrics)
                        }
                        if ($clip.metadata.duration) {
                            try { $duration = [int][Math]::Round([double]$clip.metadata.duration) } catch { [void]$_ }
                        }
                    }
                    if (-not [string]::IsNullOrWhiteSpace($audioUrl) -and -not [string]::IsNullOrWhiteSpace($title)) {
                        break
                    }
                }
            } catch { [void]$_ }
        }
    }

    # Layer 2: Public Suno song page HTML (Next.js RSC Flight payload + OpenGraph tags)
    if ([string]::IsNullOrWhiteSpace($uuid) -or [string]::IsNullOrWhiteSpace($title) -or [string]::IsNullOrWhiteSpace($artist) -or [string]::IsNullOrWhiteSpace($audioUrl) -or ([string]::IsNullOrWhiteSpace($lyrics) -and -not $isInstrumental)) {
        $pageUrl = if (-not [string]::IsNullOrWhiteSpace($uuid)) { "https://suno.com/song/$uuid" } else { $resolvedUrl }
        $pageHdrs = @{
            "User-Agent"      = $ua
            "Accept"          = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
            "Accept-Language" = "en-US,en;q=0.9"
        }
        $html = Get-HttpText $pageUrl $pageHdrs 12000
        if (-not [string]::IsNullOrWhiteSpace($html)) {
            if ([string]::IsNullOrWhiteSpace($uuid)) {
                $um = [regex]::Match($html, "(?:suno\.com/song/|cdn[0-9]*\.suno\.ai/(?:image_large_|image_)?)([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})", [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
                if ($um.Success) { $uuid = $um.Groups[1].Value.ToLowerInvariant() }
            }

            # Reconstruct Next.js App Router RSC Flight stream from self.__next_f.push([1,"..."])
            $sbFlight = New-Object System.Text.StringBuilder
            $flightMatches = [regex]::Matches($html, '__next_f\.push\(\[\s*1\s*,\s*"((?:[^"\\]|\\.)*)"\s*\]\)', [System.Text.RegularExpressions.RegexOptions]::Singleline)
            foreach ($fm in $flightMatches) {
                [void]$sbFlight.Append((ConvertFrom-EscapedJsonString $fm.Groups[1].Value))
            }
            $flightText = $sbFlight.ToString()

            # Index Next.js RSC text chunks (<hexId>:T<hexByteLen>,<utf8Text>) for $ref resolution
            $rscTextChunks = @{}
            if (-not [string]::IsNullOrWhiteSpace($flightText)) {
                $flightBytes = [System.Text.Encoding]::UTF8.GetBytes($flightText)
                $hdrMatches = [regex]::Matches($flightText, '(?:^|\n)([0-9a-fA-F]+):T([0-9a-fA-F]+),')
                foreach ($hm in $hdrMatches) {
                    try {
                        $cid = $hm.Groups[1].Value
                        $byteLen = [Convert]::ToInt32($hm.Groups[2].Value, 16)
                        if ($byteLen -gt 0 -and $byteLen -le 200000) {
                            $charOffset = $hm.Index + $hm.Length
                            $byteStart = [System.Text.Encoding]::UTF8.GetByteCount($flightText, 0, $charOffset)
                            if ($byteStart + $byteLen -le $flightBytes.Length) {
                                $rscTextChunks[$cid] = [System.Text.Encoding]::UTF8.GetString($flightBytes, $byteStart, $byteLen)
                            }
                        }
                    } catch { [void]$_ }
                }

                # Locate the target clip JSON object inside the Flight stream
                $clipObj = $null
                $clipWindow = ""
                if (-not [string]::IsNullOrWhiteSpace($uuid)) {
                    $idNeedle = "`"id`":`"$uuid`""
                    $searchFrom = 0
                    while ($searchFrom -lt $flightText.Length) {
                        $idx = $flightText.IndexOf($idNeedle, $searchFrom, [System.StringComparison]::OrdinalIgnoreCase)
                        if ($idx -lt 0) { break }
                        $openBrace = $flightText.LastIndexOf('{', $idx)
                        if ($openBrace -ge 0 -and ($idx - $openBrace) -lt 80) {
                            $candJson = Get-JsonObjectAt $flightText $openBrace
                            if ($candJson -and ($candJson.Contains("`"audio_url`"") -or $candJson.Contains("`"metadata`"") -or $candJson.Contains("`"display_name`""))) {
                                $clipWindow = $candJson
                                try {
                                    $clipObj = $candJson | ConvertFrom-Json
                                    break
                                } catch { [void]$_ }
                            }
                        }
                        $searchFrom = $idx + $idNeedle.Length
                    }
                    if ([string]::IsNullOrWhiteSpace($clipWindow)) {
                        $idx = $flightText.IndexOf($uuid, [System.StringComparison]::OrdinalIgnoreCase)
                        if ($idx -ge 0) {
                            $winStart = [Math]::Max(0, $idx - 200)
                            $winLen = [Math]::Min(18000, $flightText.Length - $winStart)
                            $clipWindow = $flightText.Substring($winStart, $winLen)
                        }
                    }
                } else {
                    $clipWindow = $flightText
                }

                if ($clipObj) {
                    if ([string]::IsNullOrWhiteSpace($title) -and $clipObj.title) { $title = ([string]$clipObj.title).Trim() }
                    if ([string]::IsNullOrWhiteSpace($artist)) {
                        if ($clipObj.display_name) { $artist = ([string]$clipObj.display_name).Trim() }
                        elseif ($clipObj.handle) { $artist = ([string]$clipObj.handle).Trim().TrimStart("@") }
                    }
                    if ([string]::IsNullOrWhiteSpace($audioUrl) -and $clipObj.audio_url) {
                        $candAu = ([string]$clipObj.audio_url).Trim()
                        if ($candAu -notmatch "/api/forbidden") { $audioUrl = $candAu }
                    }
                    if ([string]::IsNullOrWhiteSpace($coverLargeUrl) -and $clipObj.image_large_url) { $coverLargeUrl = ([string]$clipObj.image_large_url).Trim() }
                    if ([string]::IsNullOrWhiteSpace($coverUrl) -and $clipObj.image_url) { $coverUrl = ([string]$clipObj.image_url).Trim() }
                    if ($clipObj.metadata) {
                        if ($null -ne $clipObj.metadata.make_instrumental -and [bool]$clipObj.metadata.make_instrumental) { $isInstrumental = $true }
                        if ([string]::IsNullOrWhiteSpace($lyrics) -and -not $isInstrumental) {
                            $rawP = if ($clipObj.metadata.prompt) { [string]$clipObj.metadata.prompt } elseif ($clipObj.metadata.lyrics) { [string]$clipObj.metadata.lyrics } else { "" }
                            if ($rawP -match '^\$(?:T)?([0-9a-fA-F]+)$' -and $rscTextChunks.ContainsKey($Matches[1])) {
                                $rawP = $rscTextChunks[$Matches[1]]
                            }
                            $lyrics = Format-SunoLyric $rawP
                        }
                        if ($duration -le 0 -and $clipObj.metadata.duration) {
                            try { $duration = [int][Math]::Round([double]$clipObj.metadata.duration) } catch { [void]$_ }
                        }
                    }
                }

                # Regex fallback on clip window if JSON parse was partial or fields still blank
                if (-not [string]::IsNullOrWhiteSpace($clipWindow)) {
                    if ([string]::IsNullOrWhiteSpace($title)) {
                        $mt = [regex]::Match($clipWindow, '"title"\s*:\s*"((?:[^"\\]|\\.)*)"')
                        if ($mt.Success) { $title = (ConvertFrom-EscapedJsonString $mt.Groups[1].Value).Trim() }
                    }
                    if ([string]::IsNullOrWhiteSpace($artist)) {
                        $ma = [regex]::Match($clipWindow, '"display_name"\s*:\s*"((?:[^"\\]|\\.)*)"')
                        if (-not $ma.Success) { $ma = [regex]::Match($clipWindow, '"handle"\s*:\s*"((?:[^"\\]|\\.)*)"') }
                        if ($ma.Success) { $artist = (ConvertFrom-EscapedJsonString $ma.Groups[1].Value).Trim().TrimStart("@") }
                    }
                    if ([string]::IsNullOrWhiteSpace($audioUrl)) {
                        $mau = [regex]::Match($clipWindow, '"audio_url"\s*:\s*"((?:[^"\\]|\\.)*)"')
                        if ($mau.Success) {
                            $candAu = (ConvertFrom-EscapedJsonString $mau.Groups[1].Value).Trim()
                            if ($candAu -notmatch "/api/forbidden") { $audioUrl = $candAu }
                        }
                    }
                    if ([string]::IsNullOrWhiteSpace($coverLargeUrl)) {
                        $mcl = [regex]::Match($clipWindow, '"image_large_url"\s*:\s*"((?:[^"\\]|\\.)*)"')
                        if ($mcl.Success) { $coverLargeUrl = (ConvertFrom-EscapedJsonString $mcl.Groups[1].Value).Trim() }
                    }
                    if ([string]::IsNullOrWhiteSpace($coverUrl)) {
                        $mci = [regex]::Match($clipWindow, '"image_url"\s*:\s*"((?:[^"\\]|\\.)*)"')
                        if ($mci.Success) { $coverUrl = (ConvertFrom-EscapedJsonString $mci.Groups[1].Value).Trim() }
                    }
                    if ([string]::IsNullOrWhiteSpace($lyrics) -and -not $isInstrumental) {
                        $mp = [regex]::Match($clipWindow, '"prompt"\s*:\s*"((?:[^"\\]|\\.)*)"')
                        if ($mp.Success) {
                            $rawP = ConvertFrom-EscapedJsonString $mp.Groups[1].Value
                            if ($rawP -match '^\$(?:T)?([0-9a-fA-F]+)$' -and $rscTextChunks.ContainsKey($Matches[1])) {
                                $rawP = $rscTextChunks[$Matches[1]]
                            }
                            $lyrics = Format-SunoLyric $rawP
                        }
                    }
                }
            }

            # OpenGraph / HTML meta fallbacks
            $ogTitle = Get-HtmlMetaContent $html "og:title"
            if (-not [string]::IsNullOrWhiteSpace($ogTitle)) {
                $cleanOg = ($ogTitle -replace '\s*[\|\u2022\-]\s*Suno.*$', '').Trim()
                if ($cleanOg -match '^(.+?)\s+by\s+(.+)$') {
                    if ([string]::IsNullOrWhiteSpace($title)) { $title = $Matches[1].Trim() }
                    if ([string]::IsNullOrWhiteSpace($artist)) { $artist = $Matches[2].Trim().TrimStart("@") }
                } elseif ([string]::IsNullOrWhiteSpace($title) -and $cleanOg -ine "Suno") {
                    $title = $cleanOg
                }
            }
            if ([string]::IsNullOrWhiteSpace($artist)) {
                $ogDesc = Get-HtmlMetaContent $html "og:description"
                if ($ogDesc -match '\bby\s+([^\|\u2022\r\n\.]+)') {
                    $candArt = $Matches[1].Trim().TrimStart("@")
                    if ($candArt -and $candArt -ine "Suno") { $artist = $candArt }
                }
            }
            if ([string]::IsNullOrWhiteSpace($audioUrl)) {
                $ogAudio = Get-HtmlMetaContent $html "og:audio:secure_url"
                if ([string]::IsNullOrWhiteSpace($ogAudio)) { $ogAudio = Get-HtmlMetaContent $html "og:audio" }
                if (-not [string]::IsNullOrWhiteSpace($ogAudio)) { $audioUrl = $ogAudio }
            }
            if ([string]::IsNullOrWhiteSpace($coverUrl)) {
                $ogImg = Get-HtmlMetaContent $html "og:image"
                if ([string]::IsNullOrWhiteSpace($ogImg)) { $ogImg = Get-HtmlMetaContent $html "twitter:image" }
                if (-not [string]::IsNullOrWhiteSpace($ogImg) -and $ogImg -notmatch "suno\.com/images/og") { $coverUrl = $ogImg }
            }
        }
    }

    if ([string]::IsNullOrWhiteSpace($uuid) -and [string]::IsNullOrWhiteSpace($audioUrl)) {
        return $null
    }

    # Build ordered unique candidate lists for audio & cover
    $audioCands = New-Object System.Collections.Generic.List[string]
    foreach ($u in @($audioUrl, $(if ($uuid) { "https://cdn1.suno.ai/$uuid.mp3" } else { "" }), $(if ($uuid) { "https://audiopipe.suno.ai/?item_id=$uuid" } else { "" }))) {
        if (-not [string]::IsNullOrWhiteSpace($u) -and -not $audioCands.Contains($u)) { $audioCands.Add($u) }
    }
    $coverCands = New-Object System.Collections.Generic.List[string]
    foreach ($u in @($coverLargeUrl, $coverUrl, $(if ($uuid) { "https://cdn2.suno.ai/image_large_$uuid.jpeg" } else { "" }), $(if ($uuid) { "https://cdn2.suno.ai/image_$uuid.jpeg" } else { "" }), $(if ($uuid) { "https://cdn1.suno.ai/image_$uuid.png" } else { "" }))) {
        if (-not [string]::IsNullOrWhiteSpace($u) -and -not $coverCands.Contains($u)) { $coverCands.Add($u) }
    }

    if ([string]::IsNullOrWhiteSpace($title)) { $title = "Suno Song" }
    if ([string]::IsNullOrWhiteSpace($artist)) { $artist = "Suno AI" }

    return [PSCustomObject]@{
        uuid       = $uuid
        title      = $title
        artist     = $artist
        album      = "Suno AI"
        lyrics     = $lyrics
        duration   = $duration
        audioUrls  = @($audioCands)
        coverUrls  = @($coverCands)
    }
}

function Save-SunoAudioUrl([string]$AudioUrl, [string]$StageDir, [bool]$ConvertToMp3, [string]$FfmpegDir = $null) {
    if ([string]::IsNullOrWhiteSpace($AudioUrl)) { return $null }
    $tmpPath = Join-Path $StageDir ("suno_raw_" + [Guid]::NewGuid().ToString("N").Substring(0, 6) + ".tmp")
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $req = [System.Net.HttpWebRequest]::Create($AudioUrl)
        $req.Method = "GET"
        $req.AllowAutoRedirect = $true
        $req.Timeout = 45000
        $req.ReadWriteTimeout = 60000
        $req.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        $req.Referer = "https://suno.com/"
        $resp = $req.GetResponse()
        $ct = ""
        try {
            $ct = ([string]$resp.ContentType).ToLowerInvariant()
            $inStream = $resp.GetResponseStream()
            $fs = [System.IO.File]::Create($tmpPath)
            try { $inStream.CopyTo($fs) } finally { $fs.Close(); $inStream.Close() }
        } finally {
            $resp.Close()
        }
        $fi = Get-Item $tmpPath -ErrorAction SilentlyContinue
        if ($null -eq $fi -or $fi.Length -lt 2048) {
            Remove-Item -Path $tmpPath -Force -ErrorAction SilentlyContinue
            return $null
        }
        # Reject HTML/JSON error pages disguised with HTTP 200
        $headBytes = New-Object byte[] 32
        $hfs = [System.IO.File]::OpenRead($tmpPath)
        try { $hRead = $hfs.Read($headBytes, 0, 32) } finally { $hfs.Close() }
        $headTxt = [System.Text.Encoding]::ASCII.GetString($headBytes, 0, $hRead).TrimStart()
        if ($ct.Contains("text/html") -or $ct.Contains("application/json") -or $headTxt.StartsWith("<!DOCTYPE") -or $headTxt.StartsWith("<html") -or $headTxt.StartsWith("{")) {
            Remove-Item -Path $tmpPath -Force -ErrorAction SilentlyContinue
            return $null
        }
        $ext = ".mp3"
        if ($ct.Contains("mp4") -or $ct.Contains("m4a") -or $AudioUrl -match "\.m4a(\?|$)") { $ext = ".m4a" }
        elseif ($ct.Contains("wav") -or $AudioUrl -match "\.wav(\?|$)") { $ext = ".wav" }
        elseif ($ct.Contains("ogg") -or $AudioUrl -match "\.ogg(\?|$)") { $ext = ".ogg" }
        elseif ($ct.Contains("webm") -or $AudioUrl -match "\.webm(\?|$)") { $ext = ".webm" }

        $finalName = "audio$ext"
        $finalPath = Join-Path $StageDir $finalName
        if ($ConvertToMp3 -and $ext -ne ".mp3" -and $FfmpegDir) {
            $ffExe = Join-Path $FfmpegDir "ffmpeg.exe"
            if (Test-Path $ffExe) {
                $mp3Path = Join-Path $StageDir "audio.mp3"
                $psi = New-Object System.Diagnostics.ProcessStartInfo
                $psi.FileName = $ffExe
                $psi.Arguments = "-y -i `"$tmpPath`" -vn -c:a libmp3lame -q:a 0 `"$mp3Path`""
                $psi.UseShellExecute = $false
                $psi.CreateNoWindow = $true
                $p = [System.Diagnostics.Process]::Start($psi)
                $p.WaitForExit(30000) | Out-Null
                if ((Test-Path $mp3Path) -and (Get-Item $mp3Path).Length -gt 2048) {
                    Remove-Item -Path $tmpPath -Force -ErrorAction SilentlyContinue
                    return "audio.mp3"
                }
            }
        }
        Move-Item -Path $tmpPath -Destination $finalPath -Force
        return $finalName
    } catch {
        if (Test-Path $tmpPath) { Remove-Item -Path $tmpPath -Force -ErrorAction SilentlyContinue }
        return $null
    }
}

if (-not ("PulseAudioAnalyzer" -as [type])) {
    $audioAnalyzerCs = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;

public class PulseAudioAnalyzer {
    private sealed class BiquadLP {
        private readonly double b0, b1, b2, a1, a2;
        private double x1, x2, y1, y2;

        public BiquadLP(double sampleRate, double cutoffHz) {
            double fc = Math.Max(20.0, Math.Min(sampleRate * 0.45, cutoffHz));
            double w0 = 2.0 * Math.PI * fc / sampleRate;
            double cosW0 = Math.Cos(w0);
            double sinW0 = Math.Sin(w0);
            double q = 0.70710678;
            double alpha = sinW0 / (2.0 * q);
            double a0 = 1.0 + alpha;
            b0 = ((1.0 - cosW0) * 0.5) / a0;
            b1 = (1.0 - cosW0) / a0;
            b2 = ((1.0 - cosW0) * 0.5) / a0;
            a1 = (-2.0 * cosW0) / a0;
            a2 = (1.0 - alpha) / a0;
        }

        public double Process(double x) {
            double y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
            x2 = x1; x1 = x;
            y2 = y1; y1 = y;
            return y;
        }
    }

    private sealed class WindowData {
        public double StartSec;
        public double[] Onset;
        public double[] KickOnset;
        public double PeakAcf;
        public double[] Acf;
    }

    public static string Analyze(string ffmpegPath, string audioPath) {
        if (string.IsNullOrEmpty(ffmpegPath) || !File.Exists(ffmpegPath) || string.IsNullOrEmpty(audioPath) || !File.Exists(audioPath))
            return "0|0|0";

        int sr = 22050;
        int hop = 256;
        byte[] pcm = DecodeMonoPcm(ffmpegPath, audioPath, 240, sr);
        if (pcm == null || pcm.Length < sr * 2 * 4) return "0|0|0";

        int totalSamples = pcm.Length / 2;
        double durationSec = (double)totalSamples / sr;
        double fps = (double)sr / hop;

        var windows = new List<WindowData>();
        int winSamples = sr * 26;
        if (durationSec < 35.0 || totalSamples <= winSamples + sr * 4) {
            var wd = AnalyzeWindow(pcm, 0, totalSamples, sr, hop, fps);
            if (wd != null) windows.Add(wd);
        } else {
            double[] fracs = new double[] { 0.20, 0.48, 0.72 };
            foreach (double frac in fracs) {
                int center = (int)(totalSamples * frac);
                int start = center - winSamples / 2;
                if (start < 0) start = 0;
                if (start + winSamples > totalSamples) start = Math.Max(0, totalSamples - winSamples);
                int len = Math.Min(winSamples, totalSamples - start);
                var wd = AnalyzeWindow(pcm, start, len, sr, hop, fps);
                if (wd != null) windows.Add(wd);
            }
        }

        if (windows.Count == 0) return "0|0|0";

        int minLag = Math.Max(1, (int)Math.Floor(fps * 60.0 / 200.0));
        int maxLag = (int)Math.Ceiling(fps * 60.0 / 60.0);
        double[] totalComb = new double[maxLag + 2];
        double totalWeight = 0.0;
        double maxWindowPeak = 0.0;

        double[] hWeights = new double[] { 0.50, 0.28, 0.14, 0.08 };
        foreach (var wd in windows) {
            if (wd.Acf == null) continue;
            double w = Math.Max(0.05, wd.PeakAcf);
            if (wd.PeakAcf > maxWindowPeak) maxWindowPeak = wd.PeakAcf;
            totalWeight += w;

            for (int lag = minLag; lag <= maxLag; lag++) {
                double sum = 0.0;
                double wSum = 0.0;
                for (int h = 1; h <= 4; h++) {
                    int hl = lag * h;
                    if (hl < wd.Acf.Length) {
                        double v = wd.Acf[hl];
                        sum += hWeights[h - 1] * (v > 0 ? v : 0.0);
                        wSum += hWeights[h - 1];
                    }
                }
                if (wSum > 0) totalComb[lag] += w * (sum / wSum);
            }
        }

        if (totalWeight <= 0) return "0|0|0";
        for (int lag = minLag; lag <= maxLag; lag++) totalComb[lag] /= totalWeight;

        int bestLag = minLag;
        double bestScore = -1.0;
        for (int lag = minLag; lag <= maxLag; lag++) {
            double candBpm = 60.0 * fps / lag;
            double logDist = Math.Log(candBpm / 120.0);
            double prior = Math.Exp(-0.5 * (logDist / 0.45) * (logDist / 0.45));
            double score = totalComb[lag] * prior;
            if (score > bestScore) {
                bestScore = score;
                bestLag = lag;
            }
        }

        // Octave neighbor refinement (avoid jumping to weak half/double)
        double baseComb = totalComb[bestLag];
        if (bestLag * 2 <= maxLag) {
            double halfBpm = 60.0 * fps / (bestLag * 2);
            if (halfBpm >= 65.0 && totalComb[bestLag * 2] > baseComb * 1.12) {
                bestLag = bestLag * 2;
                baseComb = totalComb[bestLag];
            }
        }
        int halfLag = bestLag / 2;
        if (halfLag >= minLag) {
            double dblBpm = 60.0 * fps / halfLag;
            if (dblBpm <= 190.0 && totalComb[halfLag] > baseComb * 1.12) {
                bestLag = halfLag;
                baseComb = totalComb[bestLag];
            }
        }

        double confidence = Math.Max(maxWindowPeak, baseComb);
        if (confidence < 0.06) {
            return string.Format(CultureInfo.InvariantCulture, "0|0|{0:F3}", confidence);
        }

        // Parabolic peak interpolation around bestLag
        double delta = 0.0;
        if (bestLag > minLag && bestLag < maxLag) {
            double yL = totalComb[bestLag - 1];
            double yC = totalComb[bestLag];
            double yR = totalComb[bestLag + 1];
            double denom = (yL - 2.0 * yC + yR);
            if (Math.Abs(denom) > 1e-12) {
                delta = 0.5 * (yL - yR) / denom;
                if (delta > 0.5) delta = 0.5;
                if (delta < -0.5) delta = -0.5;
            }
        }

        double exactBpm = 60.0 * fps / (bestLag + delta);
        int bpm = (int)Math.Round(exactBpm);
        if (bpm < 40) bpm = 40;
        if (bpm > 240) bpm = 240;

        // Beat-grid phase offset via 64-bin circular phase folding
        int bins = 64;
        double beatPeriod = 60.0 / bpm;
        double[] phase = new double[bins];
        foreach (var wd in windows) {
            int n = wd.Onset.Length;
            for (int f = 0; f < n; f++) {
                double e = 0.65 * wd.KickOnset[f] + 0.35 * wd.Onset[f];
                if (e <= 0) continue;
                double t = wd.StartSec + f / fps;
                double ph = (t % beatPeriod) / beatPeriod;
                if (ph < 0) ph += 1.0;
                int bi = (int)(ph * bins) % bins;
                phase[bi] += e;
            }
        }
        double[] smooth = new double[bins];
        int bestBin = 0;
        double bestBinVal = -1.0;
        for (int b = 0; b < bins; b++) {
            double sv = 0.25 * phase[(b + bins - 1) % bins] + 0.5 * phase[b] + 0.25 * phase[(b + 1) % bins];
            smooth[b] = sv;
            if (sv > bestBinVal) { bestBinVal = sv; bestBin = b; }
        }
        int beatMs = (int)Math.Round(beatPeriod * 1000.0);
        int offsetMs = (int)Math.Round(((bestBin + 0.5) / bins) * beatPeriod * 1000.0);
        if (offsetMs < 0) offsetMs = 0;
        if (beatMs > 0 && offsetMs >= beatMs) offsetMs = beatMs - 1;

        return string.Format(CultureInfo.InvariantCulture, "{0}|{1}|{2:F3}", bpm, offsetMs, confidence);
    }

    private static WindowData AnalyzeWindow(byte[] pcm, int startSample, int sampleCount, int sr, int hop, double fps) {
        int frames = sampleCount / hop;
        if (frames < 180) return null;

        var lp180 = new BiquadLP(sr, 180.0);
        var lp2000 = new BiquadLP(sr, 2000.0);

        double[] eLow = new double[frames];
        double[] eMid = new double[frames];
        double[] eHigh = new double[frames];

        for (int f = 0; f < frames; f++) {
            int baseS = startSample + f * hop;
            double sLow = 0.0, sMid = 0.0, sHigh = 0.0;
            for (int j = 0; j < hop; j++) {
                int bi = (baseS + j) * 2;
                short s = (short)(pcm[bi] | (pcm[bi + 1] << 8));
                double x = s / 32768.0;
                double low = lp180.Process(x);
                double midLow = lp2000.Process(x);
                double mid = midLow - low;
                double high = x - midLow;
                sLow += low * low;
                sMid += mid * mid;
                sHigh += high * high;
            }
            eLow[f] = Math.Sqrt(sLow / hop);
            eMid[f] = Math.Sqrt(sMid / hop);
            eHigh[f] = Math.Sqrt(sHigh / hop);
        }

        double[] rawFlux = new double[frames];
        double[] rawKick = new double[frames];
        for (int f = 1; f < frames; f++) {
            double dLow = Math.Log(1.0 + 25.0 * eLow[f]) - Math.Log(1.0 + 25.0 * eLow[f - 1]);
            double dMid = Math.Log(1.0 + 25.0 * eMid[f]) - Math.Log(1.0 + 25.0 * eMid[f - 1]);
            double dHigh = Math.Log(1.0 + 25.0 * eHigh[f]) - Math.Log(1.0 + 25.0 * eHigh[f - 1]);
            if (dLow < 0) dLow = 0;
            if (dMid < 0) dMid = 0;
            if (dHigh < 0) dHigh = 0;
            rawKick[f] = dLow;
            rawFlux[f] = 0.50 * dLow + 0.35 * dMid + 0.15 * dHigh;
        }

        // Adaptive local mean subtraction (f-7..f+7)
        double[] onset = new double[frames];
        double[] kickOnset = new double[frames];
        int halfWin = 7;
        double mean = 0.0;
        double kickMean = 0.0;
        for (int f = 0; f < frames; f++) {
            int lo = Math.Max(0, f - halfWin);
            int hi = Math.Min(frames - 1, f + halfWin);
            double sum = 0.0, ksum = 0.0;
            int cnt = hi - lo + 1;
            for (int k = lo; k <= hi; k++) { sum += rawFlux[k]; ksum += rawKick[k]; }
            double v = rawFlux[f] - (sum / cnt);
            double kv = rawKick[f] - (ksum / cnt);
            onset[f] = v > 0 ? v : 0.0;
            kickOnset[f] = kv > 0 ? kv : 0.0;
            mean += onset[f];
            kickMean += kickOnset[f];
        }
        mean /= frames;
        double varSum = 0.0;
        double[] centered = new double[frames];
        for (int f = 0; f < frames; f++) {
            double d = onset[f] - mean;
            centered[f] = d;
            varSum += d * d;
        }
        double variance = varSum / frames;
        if (variance < 1e-9) return null;

        int maxSearchLag = Math.Min(frames / 2 - 1, (int)Math.Ceiling(fps * 60.0 / 55.0) * 4);
        int minLag = Math.Max(1, (int)Math.Floor(fps * 60.0 / 200.0));
        double[] acf = new double[maxSearchLag + 1];
        double peakAcf = 0.0;
        int maxBaseLag = Math.Min(maxSearchLag, (int)Math.Ceiling(fps * 60.0 / 60.0));

        for (int lag = minLag; lag <= maxSearchLag; lag++) {
            int cnt = frames - lag;
            if (cnt <= 16) break;
            double corr = 0.0;
            for (int f = 0; f < cnt; f++) corr += centered[f] * centered[f + lag];
            double norm = (corr / cnt) / variance;
            acf[lag] = norm;
            if (lag <= maxBaseLag && norm > peakAcf) peakAcf = norm;
        }

        return new WindowData {
            StartSec = (double)startSample / sr,
            Onset = onset,
            KickOnset = kickOnset,
            PeakAcf = Math.Max(0.0, peakAcf),
            Acf = acf
        };
    }

    private static byte[] DecodeMonoPcm(string ffmpegPath, string audioPath, int maxSec, int sr) {
        try {
            var psi = new ProcessStartInfo();
            psi.FileName = ffmpegPath;
            psi.Arguments = string.Format("-v error -i \"{0}\" -t {1} -ac 1 -ar {2} -f s16le pipe:1", audioPath, maxSec, sr);
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            int maxBytes = maxSec * sr * 2;
            using (var p = Process.Start(psi)) {
                using (var ms = new MemoryStream()) {
                    byte[] buf = new byte[16384];
                    int read;
                    while (ms.Length < maxBytes && (read = p.StandardOutput.BaseStream.Read(buf, 0, Math.Min(buf.Length, maxBytes - (int)ms.Length))) > 0) {
                        ms.Write(buf, 0, read);
                    }
                    try {
                        if (!p.HasExited) {
                            if (!p.WaitForExit(1500)) p.Kill();
                        }
                    } catch { }
                    return ms.ToArray();
                }
            }
        } catch { return null; }
    }
}
'@
    try { Add-Type -TypeDefinition $audioAnalyzerCs } catch { [void]$_ }
}

function Get-FfmpegExePath {
    $fc = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if ($fc) { return $fc.Source }
    if (Test-Path "C:\ytdlp\ffmpeg.exe") { return "C:\ytdlp\ffmpeg.exe" }
    return ""
}

function Invoke-AudioBpmDetection([string]$AudioFullPath, [string]$FfmpegExe = "") {
    $bpm = $null
    $offsetMs = 0
    $confidence = 0.0
    if ((-not [string]::IsNullOrWhiteSpace($AudioFullPath)) -and (Test-Path $AudioFullPath -PathType Leaf)) {
        try {
            $ff = if (-not [string]::IsNullOrWhiteSpace($FfmpegExe)) { $FfmpegExe } else { Get-FfmpegExePath }
            if ($ff -and (Test-Path $ff -PathType Leaf) -and ("PulseAudioAnalyzer" -as [type])) {
                $aRes = [PulseAudioAnalyzer]::Analyze($ff, $AudioFullPath)
                if ($aRes) {
                    $parts = $aRes -split "\|"
                    $rawBpm = 0
                    $rawOff = 0
                    $rawConf = 0.0
                    if ($parts.Count -ge 1) { [void][int]::TryParse($parts[0], [ref]$rawBpm) }
                    if ($parts.Count -ge 2) { [void][int]::TryParse($parts[1], [ref]$rawOff) }
                    if ($parts.Count -ge 3) { [void][double]::TryParse($parts[2], [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$rawConf) }
                    if ($rawBpm -gt 0) {
                        $bpm = [Math]::Max(40, [Math]::Min(300, $rawBpm))
                        $offsetMs = [Math]::Max(0, $rawOff)
                    }
                    $confidence = [Math]::Round($rawConf, 3)
                }
            }
        } catch { [void]$_ }
    }
    return [PSCustomObject]@{
        ok         = ($null -ne $bpm)
        bpm        = $bpm
        offsetMs   = [int]$offsetMs
        confidence = $confidence
        source     = if ($null -ne $bpm) { "audio-dsp" } else { $null }
    }
}

# Start TcpListener on first available port (bind Any so LAN Wi-Fi Sync works when enabled; protected by PIN guard)
$listener = $null
$boundPort = $Port
$lanBound = $false
for ($p = $Port; $p -lt ($Port + 20); $p++) {
    $tryListener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $p)
    try {
        $tryListener.Start()
        $listener = $tryListener
        $boundPort = $p
        $lanBound = $true
        break
    }
    catch {
        try { $tryListener.Stop() } catch { [void]$_ }
        $tryLoop = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $p)
        try {
            $tryLoop.Start()
            $listener = $tryLoop
            $boundPort = $p
            $lanBound = $false
            break
        } catch {
            try { $tryLoop.Stop() } catch { [void]$_ }
        }
    }
}

function Write-BannerLine([string]$Text = "", [string]$Color = "") {
    if ($Color) {
        $prev = [Console]::ForegroundColor
        try {
            [Console]::ForegroundColor = [ConsoleColor]$Color
            [Console]::WriteLine($Text)
        } finally {
            [Console]::ForegroundColor = $prev
        }
    } else {
        [Console]::WriteLine($Text)
    }
}

if ($null -eq $listener) {
    Write-BannerLine "Nepodarilo se spustit server na zadnem portu ($Port-$($Port+19))." "Red"
    exit 1
}

$url = "http://127.0.0.1:$boundPort/"
Write-BannerLine ""
Write-BannerLine "=============================================" "Cyan"
Write-BannerLine "  Pulse bezi na: $url" "Green"
Write-BannerLine "  Slozka s daty: $DataDir" "Gray"
Write-BannerLine "  Pro ukonceni zavrete toto okno nebo Ctrl+C" "DarkGray"
Write-BannerLine "=============================================" "Cyan"
Write-BannerLine ""

if (-not $NoBrowser) {
    Start-Process $url
}

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.NoDelay = $true
            $client.ReceiveTimeout = 15000
            $client.SendTimeout = 30000
            $stream = $client.GetStream()
            $req = Read-HttpRequest $stream
            if ($null -eq $req) { continue }
            $hasBody = ($req.ContentLength -gt 0) -or ($req.Headers.ContainsKey("transfer-encoding") -and $req.Headers["transfer-encoding"] -match "chunked")
            if ($hasBody) { $client.ReceiveTimeout = 120000 }

            $method = $req.Method
            $path = $req.Path

            if ($path -match '^/(data|api/sync/v2/file)/_(trash|backups)/') {
                Send-TextResponse $stream 403 '{}'
                continue
            }
            if ($req.Headers.ContainsKey("origin") -and $req.Headers["origin"] -notin @("http://127.0.0.1:$boundPort","http://localhost:$boundPort")) {
                Send-TextResponse $stream 403 '{}'
                continue
            }
            if ($method -eq "OPTIONS") {
                Send-TextResponse $stream 204 "" "text/plain"
                continue
            }

            # Security guard for remote connections (Wi-Fi LAN / Mobile Data tunnel)
            $remoteIp = ""
            try { $remoteIp = $client.Client.RemoteEndPoint.Address.ToString() } catch { [void]$_ }
            $isLoopback = ($remoteIp -eq "127.0.0.1" -or $remoteIp -eq "::1" -or $remoteIp -eq "::ffff:127.0.0.1")
            $isProxied = ($req.Headers.ContainsKey("x-forwarded-for") -or $req.Headers.ContainsKey("cf-connecting-ip") -or $req.Headers.ContainsKey("x-real-ip"))
            $isRemote = (-not $isLoopback) -or $isProxied

            if ($isRemote) {
                if ($path -notmatch "^/api/sync/") {
                    Send-TextResponse $stream 403 '{"error":"Vzdálený přístup je povolen jen pro synchronizaci."}'
                    continue
                }
                if ($path -in @("/api/sync/server-info", "/api/sync/toggle", "/api/sync/tunnel/start", "/api/sync/tunnel/stop", "/api/sync/open-firewall")) {
                    Send-TextResponse $stream 403 '{"error":"Povoleno pouze lokálně na PC."}'
                    continue
                }
                if (-not [bool]$SyncState["enabled"]) {
                    Send-TextResponse $stream 403 '{"error":"Synchronizace na PC je vypnutá. Zapni ji v aplikaci Pulse na PC."}'
                    continue
                }
                $reqPin = if ($req.Headers.ContainsKey("x-sync-pin")) { ([string]$req.Headers["x-sync-pin"]).Trim() }
                          elseif ($req.Query -and $req.Query.ContainsKey("pin")) { ([string]$req.Query["pin"]).Trim() }
                          else { "" }
                if ($path -ne "/api/sync/ping" -and $path -ne "/api/sync/v2/ping" -and ($reqPin -ne [string]$SyncState["pin"] -or [string]::IsNullOrWhiteSpace($SyncState["pin"]))) {
                    Send-TextResponse $stream 401 '{"error":"Neplatný PIN synchronizace."}'
                    continue
                }
            }

            # Remote commands use the same PIN guard as Sync. Only a local player can publish state.
            if ($method -eq "POST" -and $path -eq "/api/connect/player") {
                if ($req.Headers["x-pulse-player"] -ne "1") { Send-TextResponse $stream 403 '{}'; continue }
                $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                $connectPlayer = [Text.Encoding]::UTF8.GetString((Read-BodyBuffer $stream $req)) | ConvertFrom-Json
                $connectSeen = $now
                $cmd = $null
                if ($connectPlayer.enabled -and $SyncState.enabled -and $connectDeadline -gt $now) { $cmd = $connectCommand }
                $connectCommand = $null
                Send-TextResponse $stream 200 (ConvertTo-Json -InputObject @{command=$cmd;sync=[bool]$SyncState.enabled} -Depth 6 -Compress)
                continue
            }
            if ($method -eq "POST" -and $path -eq "/api/sync/connect") {
                $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                if (!$SyncState.enabled -or !$SyncState.pin -or $req.Headers["x-sync-pin"] -ne $SyncState.pin -or !$connectPlayer.enabled -or ($now-$connectSeen) -gt 5500) {
                    Send-TextResponse $stream 403 '{"error":"Connect offline"}'; continue
                }
                $payload = [Text.Encoding]::UTF8.GetString((Read-BodyBuffer $stream $req)) | ConvertFrom-Json
                if ($payload.action -in @("play","pause","prev","next","volume","take")) {
                    if ($connectCommand -and $connectDeadline -gt $now) { Send-TextResponse $stream 409 '{}'; continue }
                    $connectCommand = $payload
                    $connectDeadline = $now + 4000
                }
                Send-TextResponse $stream 200 (ConvertTo-Json -InputObject $connectPlayer -Depth 6 -Compress)
                continue
            }
            if ($method -eq "GET" -and $path -eq "/pulse.css") {
                Send-FileResponse $stream $req (Join-Path $RootDir "pulse.css")
                continue
            }
            if ($method -eq "POST" -and $path -eq "/api/sync/v2/snapshot") {
                $folder = Join-Path $DataDir ("_backups\" + (Get-Date -Format "yyyyMMdd-HHmmss-fff"))
                [void][IO.Directory]::CreateDirectory($folder)
                foreach ($src in @($SongsJsonPath,$PlaylistsJsonPath,$StatsJsonPath,$SettingsJsonPath)) {
                    Copy-Item -LiteralPath $src -Destination $folder -ErrorAction Stop
                }
                Send-TextResponse $stream 200 '{"ok":true}'
                continue
            }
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
                $modules = Get-Content -LiteralPath (Join-Path $RootDir "modules.txt") -Encoding UTF8
                $bundle = foreach ($module in $modules) {
                    if ($module -notmatch '^[a-z-]+[.]js$') { throw "Invalid Pulse module" }
                    [IO.File]::ReadAllText((Join-Path $RootDir $module))
                }
                Send-TextResponse $stream 200 ($bundle -join [Environment]::NewLine) "application/javascript; charset=utf-8"
                continue
            }
            if ($method -eq "GET" -and $path -eq "/fun.js") {
                Send-FileResponse $stream $req (Join-Path $RootDir "fun.js")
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
                $raw = Get-CachedJsonText $SongsJsonPath "[]"
                Send-TextResponse $stream 200 $raw
                continue
            }

            # POST /api/songs
            if ($method -eq "POST" -and $path -eq "/api/songs") {
                $bodyBytes = Read-BodyBuffer $stream $req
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

                $favVal = if ($null -ne $body.favorite) { [bool]$body.favorite } else { $false }
                $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                $bpmVal = ConvertTo-ValidBpm $body.bpm
                $bpmVerifiedVal = if (Test-JsonProp $body "bpmVerified") { [bool]$body.bpmVerified } else { $null -ne $bpmVal }
                $bpmSourceVal = if ($null -ne $bpmVal) { if ($body.bpmSource) { [string]$body.bpmSource } else { "manual" } } else { $null }
                $bpmOffsetVal = if ((Test-JsonProp $body "bpmOffsetMs") -and $null -ne $body.bpmOffsetMs) { [Math]::Max(0, [int]$body.bpmOffsetMs) } else { 0 }
                $bpmUpdatedVal = if ((Test-JsonProp $body "bpmUpdatedAt") -and $null -ne $body.bpmUpdatedAt -and [long]$body.bpmUpdatedAt -gt 0) { [long]$body.bpmUpdatedAt } elseif ($null -ne $bpmVal) { $nowMs } else { 0L }

                $newSong = [PSCustomObject]@{
                    id           = $id
                    title        = $title.Trim()
                    artist       = $artist.Trim()
                    album        = $album.Trim()
                    lyrics       = $lyrics
                    favorite     = $favVal
                    bpm          = $bpmVal
                    bpmVerified  = $bpmVerifiedVal
                    bpmSource    = $bpmSourceVal
                    bpmOffsetMs  = $bpmOffsetVal
                    bpmUpdatedAt  = $bpmUpdatedVal
                    metaUpdatedAt = $nowMs
                    coverUpdatedAt = 0L
                    instrumentalFile = $null
                    instrumentalUpdatedAt = 0L
                    audioFile     = $null
                    coverFile     = $null
                    createdAt     = (Get-Date).ToString("o")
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

                $songs = @(Read-SongList)
                $songs = @($newSong) + $songs
                Write-SongList $songs

                Send-TextResponse $stream 201 ($newSong | ConvertTo-Json -Depth 10)
                continue
            }

            # POST /api/songs/{id}/audio, /cover, or /instrumental
            if ($method -eq "POST" -and $path -match "^/api/songs/([a-zA-Z0-9_-]+)/(audio|cover|instrumental)$") {
                $id = $Matches[1]
                $kind = $Matches[2]
                $songs = @(Read-SongList)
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
                $defaultExt = if ($kind -eq "cover") { ".jpg" } else { ".mp3" }
                $ext = Get-SafeExtension $origName $defaultExt
                $fileName = "$kind$ext"
                $destPath = Join-Path $songDir $fileName

                $oldRel = if ($kind -eq "audio") { $target.audioFile } elseif ($kind -eq "instrumental") { $target.instrumentalFile } else { $target.coverFile }
                if ($oldRel) {
                    $oldName = Split-Path -Leaf $oldRel
                    $oldPath = Join-Path $songDir $oldName
                    if ((Test-Path $oldPath) -and ($oldPath -ne $destPath)) {
                        Remove-Item $oldPath -Force -ErrorAction SilentlyContinue
                    }
                }
                if ($kind -eq "instrumental") {
                    Get-ChildItem -Path $songDir -Filter "instrumental.*" -File -ErrorAction SilentlyContinue | Where-Object { $_.FullName -ne $destPath } | ForEach-Object {
                        Remove-Item $_.FullName -Force -ErrorAction SilentlyContinue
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
                $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                if ($kind -eq "audio") {
                    $target.audioFile = $relUrl
                }
                elseif ($kind -eq "instrumental") {
                    $target | Add-Member -NotePropertyName "instrumentalFile" -NotePropertyValue $relUrl -Force
                    $target | Add-Member -NotePropertyName "instrumentalUpdatedAt" -NotePropertyValue $nowMs -Force
                }
                else {
                    $target.coverFile = $relUrl
                    $target | Add-Member -NotePropertyName "coverUpdatedAt" -NotePropertyValue $nowMs -Force
                }
                $target | Add-Member -NotePropertyName "metaUpdatedAt" -NotePropertyValue $nowMs -Force
                Write-SongList $songs
                $SyncState["dataVersion"] = [int]$SyncState["dataVersion"] + 1

                Send-TextResponse $stream 200 ($target | ConvertTo-Json -Depth 10)
                continue
            }

            # DELETE /api/songs/{id}/cover or /instrumental
            if ($method -eq "DELETE" -and $path -match "^/api/songs/([a-zA-Z0-9_-]+)/(cover|instrumental)$") {
                $id = $Matches[1]
                $kind = $Matches[2]
                $songs = @(Read-SongList)
                $target = $songs | Where-Object { $_.id -eq $id } | Select-Object -First 1
                if ($null -eq $target) {
                    Send-TextResponse $stream 404 '{"error":"Písnička nenalezena"}'
                    continue
                }
                $songDir = Join-Path $DataDir $id
                $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                if ($kind -eq "cover") {
                    if ($target.coverFile) {
                        $oldName = Split-Path -Leaf $target.coverFile
                        $oldPath = Join-Path $songDir $oldName
                        if (Test-Path $oldPath) { Remove-Item $oldPath -Force -ErrorAction SilentlyContinue }
                        $target.coverFile = $null
                        $target | Add-Member -NotePropertyName "coverUpdatedAt" -NotePropertyValue $nowMs -Force
                        $target | Add-Member -NotePropertyName "metaUpdatedAt" -NotePropertyValue $nowMs -Force
                        Write-SongList $songs
                        $SyncState["dataVersion"] = [int]$SyncState["dataVersion"] + 1
                    }
                }
                else {
                    if (Test-Path $songDir -PathType Container) {
                        Get-ChildItem -Path $songDir -Filter "instrumental.*" -File -ErrorAction SilentlyContinue | ForEach-Object {
                            Remove-Item $_.FullName -Force -ErrorAction SilentlyContinue
                        }
                    }
                    $target | Add-Member -NotePropertyName "instrumentalFile" -NotePropertyValue $null -Force
                    $target | Add-Member -NotePropertyName "instrumentalUpdatedAt" -NotePropertyValue $nowMs -Force
                    $target | Add-Member -NotePropertyName "metaUpdatedAt" -NotePropertyValue $nowMs -Force
                    Write-SongList $songs
                    $SyncState["dataVersion"] = [int]$SyncState["dataVersion"] + 1
                }
                Send-TextResponse $stream 200 ($target | ConvertTo-Json -Depth 10)
                continue
            }

            # GET /api/songs/{id}/download (Export music file with embedded cover art, lyrics, title, artist, album & BPM)
            if ($method -eq "GET" -and $path -match "^/api/songs/([a-zA-Z0-9_-]+)/download$") {
                $id = $Matches[1]
                $songs = @(Read-SongList)
                $target = $songs | Where-Object { $_.id -eq $id } | Select-Object -First 1
                if ($null -eq $target -or -not $target.audioFile) {
                    Send-TextResponse $stream 404 '{"error":"Písnička nebo její audio soubor nebyl nalezen."}'
                    continue
                }
                $audioRel = (([string]$target.audioFile) -replace "^/", "") -replace "/", "\"
                $audioFull = Join-Path $RootDir $audioRel
                if (-not (Test-Path $audioFull)) {
                    Send-TextResponse $stream 404 '{"error":"Audio soubor nebyl nalezen na disku."}'
                    continue
                }

                $rawTitle = if ($target.title) { ([string]$target.title).Trim() } else { "Skladba" }
                $rawArtist = if ($target.artist) { ([string]$target.artist).Trim() } else { "" }
                $rawAlbum = if ($target.album) { ([string]$target.album).Trim() } else { "" }
                $rawLyrics = if ($target.lyrics) { [string]$target.lyrics } else { "" }
                $bpmVal = if ($null -ne $target.bpm -and [int]$target.bpm -gt 0) { [int]$target.bpm } else { 0 }

                $baseName = if ($rawArtist) { "$rawArtist - $rawTitle" } else { $rawTitle }
                $safeBase = ($baseName -replace '[\\/:*?"<>|\r\n]+', ' ').Trim()
                if ([string]::IsNullOrWhiteSpace($safeBase)) { $safeBase = "song_$id" }
                if ($safeBase.Length -gt 120) { $safeBase = $safeBase.Substring(0, 120).Trim() }

                $coverFull = ""
                if ($target.coverFile) {
                    $cRel = (([string]$target.coverFile) -replace "^/", "") -replace "/", "\"
                    $cCand = Join-Path $RootDir $cRel
                    if (Test-Path $cCand) { $coverFull = $cCand }
                }

                $ffCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
                $ffExe = if ($ffCmd) { $ffCmd.Source } elseif (Test-Path "C:\ytdlp\ffmpeg.exe") { "C:\ytdlp\ffmpeg.exe" } else { $null }

                # Integer milliseconds are positions in the original recording.
                $pitch = 0
                $fromMs = 0
                $toMs = 0
                if (($req.Query.ContainsKey("pitch") -and ![int]::TryParse($req.Query["pitch"],[ref]$pitch)) -or
                    ($req.Query.ContainsKey("from") -and ![int]::TryParse($req.Query["from"],[ref]$fromMs)) -or
                    ($req.Query.ContainsKey("to") -and ![int]::TryParse($req.Query["to"],[ref]$toMs)) -or
                    $pitch -lt -12 -or $pitch -gt 12 -or $fromMs -lt 0 -or
                    ($req.Query.ContainsKey("to") -and $toMs -le $fromMs)) {
                    Send-TextResponse $stream 400 '{"error":"Invalid export range or pitch"}'
                    continue
                }
                $edited = $pitch -ne 0 -or $fromMs -gt 0 -or $toMs -gt 0
                if ($edited) {
                    $rate = [Math]::Pow(2.0, $pitch / 12.0)
                    $sampleRate = [int][Math]::Round(48000 * $rate)
                    $bpmVal = [int][Math]::Round($bpmVal * $rate)
                    $af = "atrim=start=${fromMs}ms"
                    if ($toMs) { $af += ":end=${toMs}ms" }
                    $af += ",asetpts=PTS-STARTPTS"
                    if ($pitch) {
                        $af += ",aresample=48000,asetrate=$sampleRate,aresample=48000"
                        $safeBase += " ($pitch st)"
                    }
                    if ($fromMs -or $toMs) {
                        $safeBase += " (clip)"
                        $rawLyrics = ""
                    } elseif ($rawLyrics) {
                        # Shift synchronized LRC timestamps with the playback speed.
                        $rawLyrics = [regex]::Replace($rawLyrics,'\[(\d{1,4}):(\d{2})(?:[.:](\d{1,3}))?\]',{
                            param($m)
                            $ms = [int]$m.Groups[1].Value * 60000 + [int]$m.Groups[2].Value * 1000 + [int]$m.Groups[3].Value.PadRight(3,'0')
                            $cs = [int][Math]::Round($ms / $rate / 10)
                            '[{0:00}:{1:00}.{2:00}]' -f [Math]::Floor($cs/6000),[Math]::Floor(($cs%6000)/100),($cs%100)
                        })
                    }
                }
                $exportFile = $audioFull
                $exportExt = [System.IO.Path]::GetExtension($audioFull).ToLowerInvariant()
                $exportMime = Get-MimeType $audioFull
                $tmpDir = $null

                if ($ffExe) {
                    try {
                        $client.SendTimeout = 120000
                        $tmpDir = Join-Path $StagingRoot ("dl_" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + "_" + ([Guid]::NewGuid().ToString("N").Substring(0, 5)))
                        New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null

                        $escMeta = {
                            param([string]$s)
                            if ($null -eq $s) { return "" }
                            $x = $s -replace "\\", "\\"
                            $x = $x -replace "=", "\="
                            $x = $x -replace ";", "\;"
                            $x = $x -replace "#", "\#"
                            $x = $x -replace "`r`n", "`n"
                            $x = $x -replace "`r", "`n"
                            $x = $x -replace "`n", "\`n"
                            return $x
                        }

                        $metaLines = New-Object System.Collections.Generic.List[string]
                        $metaLines.Add(";FFMETADATA1")
                        if ($rawTitle)  { $metaLines.Add("title=" + (& $escMeta $rawTitle)) }
                        if ($rawArtist) { $metaLines.Add("artist=" + (& $escMeta $rawArtist)) }
                        if ($rawAlbum)  { $metaLines.Add("album=" + (& $escMeta $rawAlbum)) }
                        if ($bpmVal -gt 0) { $metaLines.Add("TBPM=$bpmVal") }
                        if (-not [string]::IsNullOrWhiteSpace($rawLyrics)) {
                            $metaLines.Add("lyrics-eng=" + (& $escMeta $rawLyrics))
                            $metaLines.Add("lyrics=" + (& $escMeta $rawLyrics))
                        }
                        $metaPath = Join-Path $tmpDir "meta.txt"
                        [System.IO.File]::WriteAllText($metaPath, ($metaLines -join "`n") + "`n", $Utf8NoBom)

                        $outMp3 = Join-Path $tmpDir "export.mp3"
                        $isMp3 = ($exportExt -eq ".mp3")
                        $argsList = New-Object System.Collections.Generic.List[string]
                        $argsList.Add("-y -hide_banner -loglevel error")
                        $argsList.Add("-i `"$audioFull`"")
                        if ($coverFull) { $argsList.Add("-i `"$coverFull`"") }
                        $argsList.Add("-f ffmetadata -i `"$metaPath`"")
                        $metaIdx = if ($coverFull) { 2 } else { 1 }
                        $argsList.Add("-map 0:a")
                        if ($coverFull) {
                            $argsList.Add("-map 1:v -c:v mjpeg -disposition:v:0 attached_pic -metadata:s:v title=`"Album cover`" -metadata:s:v comment=`"Cover (front)`"")
                        }
                        $argsList.Add("-map_metadata $metaIdx -id3v2_version 3")
                        if ($edited) { $argsList.Add("-af $af -c:a libmp3lame -q:a 2") }
                        elseif ($isMp3) { $argsList.Add("-c:a copy") }
                        else { $argsList.Add("-c:a libmp3lame -q:a 2") }
                        $argsList.Add("`"$outMp3`"")

                        $psi = New-Object System.Diagnostics.ProcessStartInfo
                        $psi.FileName = $ffExe
                        $psi.Arguments = ($argsList -join " ")
                        $psi.UseShellExecute = $false
                        $psi.CreateNoWindow = $true
                        $psi.RedirectStandardError = $true
                        $proc = [System.Diagnostics.Process]::Start($psi)
                        $null = $proc.StandardError.ReadToEnd()
                        $proc.WaitForExit(90000) | Out-Null

                        if ($proc.ExitCode -eq 0 -and (Test-Path $outMp3) -and (Get-Item $outMp3).Length -gt 1024) {
                            $exportFile = $outMp3
                            $exportExt = ".mp3"
                            $exportMime = "audio/mpeg"
                        }
                    } catch { [void]$_ }
                }

                try {
                    if ($edited -and $exportFile -eq $audioFull) {
                        Send-TextResponse $stream 500 '{"error":"FFmpeg export failed"}'
                        continue
                    }
                    $dlName = "$safeBase$exportExt"
                    $asciiName = ($dlName -replace '[^\x20-\x7E]', '_') -replace '"', ''
                    $utf8Encoded = [System.Uri]::EscapeDataString($dlName)
                    $fi = New-Object System.IO.FileInfo $exportFile
                    $len = $fi.Length
                    $hdr = "HTTP/1.1 200 OK`r`n" +
                        "Content-Type: $exportMime`r`n" +
                        "Content-Length: $len`r`n" +
                        "Content-Disposition: attachment; filename=`"$asciiName`"; filename*=UTF-8''$utf8Encoded`r`n" +
                        "Cache-Control: no-store`r`n" +
                        "Connection: close`r`n`r`n"
                    $hdrBytes = [System.Text.Encoding]::ASCII.GetBytes($hdr)
                    $stream.Write($hdrBytes, 0, $hdrBytes.Length)
                    $fs = [System.IO.File]::OpenRead($exportFile)
                    try {
                        $buf = New-Object byte[] 65536
                        while (($r = $fs.Read($buf, 0, $buf.Length)) -gt 0) {
                            $stream.Write($buf, 0, $r)
                        }
                    } finally {
                        $fs.Close()
                    }
                    $stream.Flush()
                } finally {
                    if ($tmpDir -and (Test-Path $tmpDir)) {
                        Remove-Item -Path $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
                    }
                }
                continue
            }

            # PUT /api/songs/{id}
            if ($method -eq "PUT" -and $path -match "^/api/songs/([a-zA-Z0-9_-]+)$") {
                $id = $Matches[1]
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json

                $songs = @(Read-SongList)
                $target = $songs | Where-Object { $_.id -eq $id } | Select-Object -First 1

                if ($null -eq $target) {
                    Send-TextResponse $stream 404 '{"error":"Písnička nenalezena"}'
                    continue
                }

                if ($null -ne $body.title) { $target.title = ([string]$body.title).Trim() }
                if ($null -ne $body.artist) { $target | Add-Member -NotePropertyName "artist" -NotePropertyValue (([string]$body.artist).Trim()) -Force }
                if ($null -ne $body.album) { $target | Add-Member -NotePropertyName "album" -NotePropertyValue (([string]$body.album).Trim()) -Force }
                if ($null -ne $body.favorite) {
                    $target | Add-Member -NotePropertyName "favorite" -NotePropertyValue ([bool]$body.favorite) -Force
                }
                if (Test-JsonProp $body "bpm") {
                    $bpmInt = ConvertTo-ValidBpm $body.bpm
                    $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                    $target | Add-Member -NotePropertyName "bpm" -NotePropertyValue $bpmInt -Force
                    $vFlag = if (Test-JsonProp $body "bpmVerified") { [bool]$body.bpmVerified } else { $null -ne $bpmInt }
                    $target | Add-Member -NotePropertyName "bpmVerified" -NotePropertyValue $vFlag -Force
                    $srcVal = if ($null -ne $bpmInt) { if ($body.bpmSource) { [string]$body.bpmSource } else { "manual" } } else { $null }
                    $target | Add-Member -NotePropertyName "bpmSource" -NotePropertyValue $srcVal -Force
                    if ((Test-JsonProp $body "bpmOffsetMs") -and $null -ne $body.bpmOffsetMs) {
                        $target | Add-Member -NotePropertyName "bpmOffsetMs" -NotePropertyValue ([Math]::Max(0, [int]$body.bpmOffsetMs)) -Force
                    } elseif ($null -eq $bpmInt) {
                        $target | Add-Member -NotePropertyName "bpmOffsetMs" -NotePropertyValue 0 -Force
                    }
                    $tsVal = if ((Test-JsonProp $body "bpmUpdatedAt") -and $null -ne $body.bpmUpdatedAt -and [long]$body.bpmUpdatedAt -gt 0) { [long]$body.bpmUpdatedAt } else { $nowMs }
                    $target | Add-Member -NotePropertyName "bpmUpdatedAt" -NotePropertyValue $tsVal -Force
                } else {
                    if ((Test-JsonProp $body "bpmOffsetMs") -and $null -ne $body.bpmOffsetMs) {
                        $target | Add-Member -NotePropertyName "bpmOffsetMs" -NotePropertyValue ([Math]::Max(0, [int]$body.bpmOffsetMs)) -Force
                    }
                    if (Test-JsonProp $body "bpmVerified") {
                        $target | Add-Member -NotePropertyName "bpmVerified" -NotePropertyValue ([bool]$body.bpmVerified) -Force
                    }
                }
                if (Test-JsonProp $body "lyricVersion") {
                    $v = $body.lyricVersion
                    $vid = [string]$v.id
                    $label = ([string]$v.label).Trim()
                    $text = ([string]$v.text).Trim()
                    if ($vid -notmatch '^[a-zA-Z0-9_-]{1,64}$' -or ($v.remove -ne $true -and (!$label -or !$text -or $label.Length -gt 64 -or $text.Length -gt 100000))) {
                        Send-TextResponse $stream 400 '{"error":"Invalid lyric version"}'
                        continue
                    }
                    $stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                    foreach ($prev in $target.lyricVersions) {
                        if ($prev.id -eq $vid) { $stamp = [Math]::Max($stamp, ([long]$prev.updatedAt + 1)) }
                    }
                    $versions = @($target.lyricVersions | Where-Object { $_ -and $_.id -ne $vid })
                    if ($v.remove -ne $true) {
                        if ($versions | Where-Object { !$_.deleted -and $_.label -eq $label }) {
                            Send-TextResponse $stream 409 '{"error":"Duplicate lyric version"}'
                            continue
                        }
                        $versions += [PSCustomObject]@{ id=$vid; label=$label; text=$text; updatedAt=$stamp }
                    } else {
                        $versions += [PSCustomObject]@{ id=$vid; deleted=$true; updatedAt=$stamp }
                    }
                    $target | Add-Member -NotePropertyName lyricVersions -NotePropertyValue $versions -Force
                }
                if ($null -ne $body.lyrics) {
                    $target | Add-Member -NotePropertyName lyrics -NotePropertyValue ([string]$body.lyrics) -Force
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

                $metaNowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                $target | Add-Member -NotePropertyName "metaUpdatedAt" -NotePropertyValue $metaNowMs -Force
                Write-SongList $songs
                $SyncState["dataVersion"] = [int]$SyncState["dataVersion"] + 1
                Send-TextResponse $stream 200 ($target | ConvertTo-Json -Depth 10)
                continue
            }

            $trash = Join-Path $DataDir "_trash"
            if ($method -eq "GET" -and $path -eq "/api/trash") {
                $items = @(Get-ChildItem -LiteralPath $trash -Filter "*.json" -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | ForEach-Object {
                    $item = [IO.File]::ReadAllText($_.FullName) | ConvertFrom-Json
                    [PSCustomObject]@{ id=$item.id; title=$item.title }
                })
                Send-TextResponse $stream 200 (ConvertTo-Json -InputObject $items -Compress)
                continue
            }
            if ($method -eq "POST" -and $path -match "^/api/restore/([a-zA-Z0-9_-]+)$") {
                $id = $Matches[1]
                $record = Join-Path $trash "$id.json"
                $songs = @(Read-SongList)
                $dest = Join-Path $DataDir $id
                if (($songs.id -contains $id) -or (Test-Path -LiteralPath $dest) -or !(Test-Path -LiteralPath $record)) {
                    Send-TextResponse $stream 409 '{"error":"conflict"}'
                    continue
                }
                $item = [IO.File]::ReadAllText($record) | ConvertFrom-Json
                $src = Join-Path $trash $id
                if (Test-Path -LiteralPath $src) { [IO.Directory]::Move($src,$dest) }
                Write-SongList ($songs + @($item))
                [IO.File]::Move($record, $record + "." + [guid]::NewGuid().ToString("N") + ".restored")
                Send-TextResponse $stream 200 '{"ok":true}'
                continue
            }
            # DELETE /api/songs/{id}
            if ($method -eq "DELETE" -and $path -match "^/api/songs/([a-zA-Z0-9_-]+)$") {
                $id = $Matches[1]
                $songs = @(Read-SongList)
                $item = $songs | Where-Object { $_.id -eq $id } | Select-Object -First 1
                if (!$item -or $id -in @("_trash","_backups","_staging","translations")) {
                    Send-TextResponse $stream 404 '{"error":"unknown"}'
                    continue
                }
                [void][IO.Directory]::CreateDirectory($trash)
                $record = Join-Path $trash "$id.json"
                if (Test-Path -LiteralPath $record) {
                    Send-TextResponse $stream 409 '{"error":"conflict"}'
                    continue
                }
                [IO.File]::WriteAllText($record, ($item | ConvertTo-Json -Depth 10 -Compress), $Utf8NoBom)
                $songDir = Join-Path $DataDir $id
                if (Test-Path -LiteralPath $songDir) { [IO.Directory]::Move($songDir,(Join-Path $trash $id)) }
                $remaining = @($songs | Where-Object { $_.id -ne $id })
                Write-SongList $remaining

                # Also remove deleted song from any playlists
                $playlists = @(Read-PlaylistList)
                $plChanged = $false
                foreach ($pl in $playlists) {
                    $curIds = @($pl.songIds | Where-Object { $_ -ne $id })
                    if ($curIds.Count -ne @($pl.songIds).Count) {
                        $pl.songIds = [string[]]$curIds
                        $plChanged = $true
                    }
                }
                if ($plChanged) { Write-PlaylistList $playlists }

                Send-TextResponse $stream 200 '{"deleted":true}'
                continue
            }

            # GET /api/playlists
            if ($method -eq "GET" -and $path -eq "/api/playlists") {
                $raw = Get-CachedJsonText $PlaylistsJsonPath "[]"
                Send-TextResponse $stream 200 $raw
                continue
            }

            # POST /api/playlists
            if ($method -eq "POST" -and $path -eq "/api/playlists") {
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json

                $name = if ($body.name) { ([string]$body.name).Trim() } else { "Nový playlist" }
                if ([string]::IsNullOrWhiteSpace($name)) { $name = "Nový playlist" }
                $songIds = [string[]]@()
                if ($null -ne $body.songIds) {
                    $songIds = [string[]]@($body.songIds | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
                }

                $plId = "pl_" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + "_" + ([Guid]::NewGuid().ToString("N").Substring(0, 5))
                $isSmart = if ($null -ne $body.smart) { [bool]$body.smart } else { $false }
                $newPl = [PSCustomObject]@{
                    id        = $plId
                    name      = $name
                    songIds   = $songIds
                    smart     = $isSmart
                    rules     = if ($isSmart -and $null -ne $body.rules) { $body.rules } else { $null }
                    createdAt = (Get-Date).ToString("o")
                }

                $playlists = @(Read-PlaylistList)
                $playlists = $playlists + @($newPl)
                Write-PlaylistList $playlists

                Send-TextResponse $stream 201 ($newPl | ConvertTo-Json -Depth 10)
                continue
            }

            # PUT /api/playlists/{id}
            if ($method -eq "PUT" -and $path -match "^/api/playlists/([a-zA-Z0-9_-]+)$") {
                $plId = $Matches[1]
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json

                $playlists = @(Read-PlaylistList)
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
                if ($null -ne $body.smart) {
                    $target | Add-Member -NotePropertyName "smart" -NotePropertyValue ([bool]$body.smart) -Force
                }
                if ($null -ne $body.rules) {
                    $target | Add-Member -NotePropertyName "rules" -NotePropertyValue $body.rules -Force
                }

                Write-PlaylistList $playlists
                Send-TextResponse $stream 200 ($target | ConvertTo-Json -Depth 10)
                continue
            }

            # DELETE /api/playlists/{id}
            if ($method -eq "DELETE" -and $path -match "^/api/playlists/([a-zA-Z0-9_-]+)$") {
                $plId = $Matches[1]
                $playlists = @(Read-PlaylistList)
                $remaining = @($playlists | Where-Object { $_.id -ne $plId })
                Write-PlaylistList $remaining
                Send-TextResponse $stream 200 '{"deleted":true}'
                continue
            }

            # POST /api/find-lyrics (LRCLIB -> NetEase LRC -> Lyrist -> lyrics.ovh)
            if ($method -eq "POST" -and $path -eq "/api/find-lyrics") {
                $bodyBytes = Read-BodyBuffer $stream $req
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

                $found = Find-SongLyric -Title $title -Artist $artist -Album $album -Duration $duration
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

            # POST /api/yt-search (Search YouTube directly inside Pulse via yt-dlp)
            if ($method -eq "POST" -and $path -eq "/api/yt-search") {
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json
                $query = if ($body.query) { (([string]$body.query) -replace '["`$\\]', ' ').Trim() } else { "" }
                $limit = if ($body.limit) { [Math]::Max(1, [Math]::Min(12, [int]$body.limit)) } else { 8 }
                if ([string]::IsNullOrWhiteSpace($query)) {
                    Send-TextResponse $stream 400 '{"error":"Zadej hledaný název skladby nebo interpreta."}'
                    continue
                }
                $ytdlpCmd = Get-Command yt-dlp -ErrorAction SilentlyContinue
                $ytdlpExe = if ($ytdlpCmd) { $ytdlpCmd.Source } elseif (Test-Path "C:\ytdlp\yt-dlp.exe") { "C:\ytdlp\yt-dlp.exe" } else { $null }
                if (-not $ytdlpExe) {
                    Send-TextResponse $stream 500 '{"error":"Nebyl nalezen yt-dlp.exe na tomto počítači."}'
                    continue
                }

                $psi = New-Object System.Diagnostics.ProcessStartInfo
                $psi.FileName = $ytdlpExe
                $psi.Arguments = "--flat-playlist --dump-json --no-warnings --socket-timeout 15 `"ytsearch${limit}:$query`""
                $psi.UseShellExecute = $false
                $psi.CreateNoWindow = $true
                $psi.RedirectStandardOutput = $true
                $psi.RedirectStandardError = $true
                $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
                $p = [System.Diagnostics.Process]::Start($psi)
                $stdoutTask = $p.StandardOutput.ReadToEndAsync()
                $stderrTask = $p.StandardError.ReadToEndAsync()
                if (-not $p.WaitForExit(25000)) {
                    try { $p.Kill() } catch {}
                    $p.Dispose()
                    Send-TextResponse $stream 504 '{"error":"YouTube neodpovídá. Zkus hledání znovu."}'
                    continue
                }
                $outText = $stdoutTask.Result
                $failedSearch = $p.ExitCode -ne 0
                $p.Dispose()

                $results = New-Object System.Collections.Generic.List[object]
                foreach ($ln in ($outText -split "`r?`n")) {
                    $tr = $ln.Trim()
                    if (-not ($tr.StartsWith("{") -and $tr.EndsWith("}"))) { continue }
                    try {
                        $item = $tr | ConvertFrom-Json
                        $vid = if ($item.id) { [string]$item.id } else { "" }
                        if ([string]::IsNullOrWhiteSpace($vid)) { continue }
                        $vTitle = if ($item.title) { ([string]$item.title).Trim() } else { "Bez názvu" }
                        $vUploader = if ($item.uploader) { ([string]$item.uploader).Trim() } elseif ($item.channel) { ([string]$item.channel).Trim() } else { "" }
                        $vUploader = $vUploader -replace "\s*-\s*Topic$", ""
                        $vDur = if ($item.duration) { [int][Math]::Round([double]$item.duration) } else { 0 }
                        $vThumb = "https://i.ytimg.com/vi/$vid/hqdefault.jpg"
                        if ($item.thumbnails -and @($item.thumbnails).Count -gt 0) {
                            $bestT = @($item.thumbnails) | Where-Object { $_.url } | Select-Object -Last 1
                            if ($bestT -and $bestT.url) { $vThumb = [string]$bestT.url }
                        }
                        $vUrl = if ($item.url -and ([string]$item.url).StartsWith("http")) { [string]$item.url } else { "https://www.youtube.com/watch?v=$vid" }
                        $results.Add([PSCustomObject]@{
                            id        = $vid
                            title     = $vTitle
                            uploader  = $vUploader
                            duration  = $vDur
                            url       = $vUrl
                            thumbnail = $vThumb
                        })
                    } catch { [void]$_ }
                }
                if ($failedSearch -and !$results.Count) {
                    Send-TextResponse $stream 502 '{"error":"Vyhledávání selhalo. Zkontroluj připojení a verzi yt-dlp."}'
                    continue
                }
                $respObj = [PSCustomObject]@{ results = $results.ToArray() }
                Send-TextResponse $stream 200 ($respObj | ConvertTo-Json -Depth 5)
                continue
            }

            # POST /api/import-url (YouTube / YouTube Music via local yt-dlp + ffmpeg + LRCLIB lyrics)
            if ($method -eq "POST" -and $path -eq "/api/import-url") {
                $client.ReceiveTimeout = 180000
                $client.SendTimeout = 180000
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json
                $url = if ($body.url) { ([string]$body.url).Trim() } else { "" }
                $convertToMp3 = if ($null -ne $body.convertToMp3) { [bool]$body.convertToMp3 } else { $false }
                $convertCoverToJpg = if ($null -ne $body.convertCoverToJpg) { [bool]$body.convertCoverToJpg } else { $false }

                if ($url -notmatch "^(https?://|spotify:|(?:www\.|app\.)?suno\.(?:com|ai)/)") {
                    Send-TextResponse $stream 400 '{"error":"Zadej platný odkaz (YouTube, Spotify nebo Suno)"}'
                    continue
                }

                # Direct Suno AI song import (audio, square cover, lyrics, author)
                if (Test-SunoUrl $url) {
                    $sunoMeta = Get-SunoTrackMeta $url
                    if ($null -eq $sunoMeta) {
                        Send-TextResponse $stream 400 '{"error":"Nepodařilo se načíst skladbu ze Suno. Zkontroluj, že je odkaz správný a skladba je veřejná (Public) nebo sdílená."}'
                        continue
                    }
                    $ffmpegCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
                    $ffmpegDir = if ($ffmpegCmd) { Split-Path -Parent $ffmpegCmd.Source } elseif (Test-Path "C:\ytdlp\ffmpeg.exe") { "C:\ytdlp" } else { $null }
                    $token = "imp_" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + "_" + ([Guid]::NewGuid().ToString("N").Substring(0, 6))
                    $stageDir = Join-Path $StagingRoot $token
                    New-Item -ItemType Directory -Path $stageDir -Force | Out-Null

                    $audioName = $null
                    foreach ($au in @($sunoMeta.audioUrls)) {
                        if ($au -match "/api/forbidden") { continue }
                        $savedAudio = Save-SunoAudioUrl $au $stageDir $convertToMp3 $ffmpegDir
                        if ($savedAudio) { $audioName = $savedAudio; break }
                    }

                    $hasCover = $false
                    $coverPreviewUrl = $null
                    $sqCoverPath = Join-Path $stageDir "cover.jpg"
                    foreach ($cu in @($sunoMeta.coverUrls)) {
                        if (Save-ImageUrlToSquareJpeg $cu $sqCoverPath $ffmpegDir) {
                            $hasCover = $true
                            $coverPreviewUrl = "/api/staging/$token/cover.jpg"
                            break
                        }
                    }

                    $hasAudio = -not [string]::IsNullOrWhiteSpace($audioName)
                    if (-not $hasAudio -and -not $hasCover -and [string]::IsNullOrWhiteSpace($sunoMeta.lyrics) -and $sunoMeta.title -eq "Suno Song") {
                        Remove-Item -Path $stageDir -Recurse -Force -ErrorAction SilentlyContinue
                        Send-TextResponse $stream 500 '{"error":"Ze Suno odkazu se nepodařilo nic načíst. Zkontroluj, že je skladba veřejná (Public)."}'
                        continue
                    }

                    $warningMsg = if (-not $hasAudio) {
                        "Suno nově blokuje přímé stažení audia bez přihlášení (HTTP 403 / chráněný stream). Název, autor, cover art i lyrics byly načteny — přilož jen MP3/WAV stažené ze Suno a klikni na Uložit."
                    } else { "" }

                    $respObj = [PSCustomObject]@{
                        token           = $token
                        title           = $sunoMeta.title
                        artist          = $sunoMeta.artist
                        album           = $sunoMeta.album
                        lyrics          = $sunoMeta.lyrics
                        lyricsSynced    = $false
                        hasAudio        = $hasAudio
                        audioName       = $audioName
                        hasCover        = $hasCover
                        coverPreviewUrl = $coverPreviewUrl
                        warning         = $warningMsg
                    }
                    Send-TextResponse $stream 200 ($respObj | ConvertTo-Json -Depth 4)
                    continue
                }

                $spMeta = $null
                $downloadTarget = $url
                if (Test-SpotifyUrl $url) {
                    $spEnt = Resolve-SpotifyEntity $url
                    if ($null -eq $spEnt) {
                        Send-TextResponse $stream 400 '{"error":"Neplatný Spotify odkaz. Zadej odkaz na skladbu (open.spotify.com/track/...)."}'
                        continue
                    }
                    if ($spEnt.type -eq "playlist" -or $spEnt.type -eq "album") {
                        $kindLabel = if ($spEnt.type -eq "album") { "album" } else { "playlist" }
                        $errJson = @{ error = "Toto je Spotify $kindLabel – pro stažení celého seznamu použij tlačítko Stáhnout playlist v levém panelu." } | ConvertTo-Json -Compress
                        Send-TextResponse $stream 400 $errJson
                        continue
                    }
                    $spMeta = Get-SpotifyTrackMeta $spEnt.id
                    if ($null -eq $spMeta) {
                        Send-TextResponse $stream 500 '{"error":"Nepodařilo se načíst metadata skladby ze Spotify."}'
                        continue
                    }
                    $qParts = @($spMeta.artist, $spMeta.title) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
                    $cleanQuery = (($qParts -join " - ") -replace '"', '')
                    $downloadTarget = "ytsearch1:$cleanQuery official audio"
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
                $ytArgs += "`"$downloadTarget`""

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
                        try { $meta = $tr | ConvertFrom-Json; break } catch { [void]$_ }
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
                $sqCoverPath = Join-Path $stageDir "cover.jpg"
                if ($spMeta -and -not [string]::IsNullOrWhiteSpace($spMeta.coverUrl) -and (Save-ImageUrlToSquareJpeg $spMeta.coverUrl $sqCoverPath $ffmpegDir)) {
                    $hasCover = $true
                    $coverPreviewUrl = "/api/staging/$token/cover.jpg"
                } elseif ($coverObj) {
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

                if ($spMeta) {
                    $title = $spMeta.title
                    $artist = $spMeta.artist
                    $album = $spMeta.album
                    $duration = [int]$spMeta.duration
                } elseif ($meta) {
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
                    $foundLrc = Find-SongLyric -Title $title -Artist $artist -Album $album -Duration $duration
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
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json
                $plUrl = if ($body.url) { ([string]$body.url).Trim() } else { "" }
                $customPlName = if ($body.playlistName) { ([string]$body.playlistName).Trim() } else { "" }
                $convertMp3 = if ($null -ne $body.convertToMp3) { [bool]$body.convertToMp3 } else { $true }

                if ($plUrl -notmatch "^(https?://|spotify:)") {
                    Send-TextResponse $stream 400 '{"error":"Zadej platný odkaz na playlist nebo album (YouTube / Spotify)"}'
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
                $PlImportState["cancelRequested"] = $false
                $PlImportState["currentPid"] = 0

                $psBg = [PowerShell]::Create()
                $psBg.AddScript({
                    param($Url, $CustomName, $ConvertMp3, $YtdlpExe, $FfmpegDir, $DataDir, $SongsJsonPath, $PlaylistsJsonPath, $State, $FindLyricsDef, $CropCoverDef, $SpotifyDefs)
                    $ErrorActionPreference = "Stop"
                    $Utf8 = New-Object System.Text.UTF8Encoding $false
                    . ([scriptblock]::Create($FindLyricsDef))
                    . ([scriptblock]::Create($CropCoverDef))
                    . ([scriptblock]::Create($SpotifyDefs))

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
                            $j = ConvertTo-Json -InputObject $arr -Depth 6 -Compress
                            if ($arr.Count -eq 1 -and -not $j.TrimStart().StartsWith("[")) { $j = "[$j]" }
                        }
                        [System.IO.File]::WriteAllText($p, $j, $Utf8)
                    }

                    try {
                        $isSpotifyCol = Test-SpotifyUrl $Url
                        $entries = @()
                        $finalName = ""

                        if ($isSpotifyCol) {
                            $spEnt = Resolve-SpotifyEntity $Url
                            if ($null -eq $spEnt -or ($spEnt.type -ne "playlist" -and $spEnt.type -ne "album")) {
                                throw "Zadej platný odkaz na veřejný Spotify playlist nebo album."
                            }
                            $spCol = Get-SpotifyCollectionMeta $spEnt.type $spEnt.id
                            if ($null -eq $spCol -or @($spCol.tracks).Count -eq 0) {
                                throw "Nepodařilo se načíst skladby ze Spotify (zkontroluj, že je playlist veřejný)."
                            }
                            $finalName = if (-not [string]::IsNullOrWhiteSpace($CustomName)) { $CustomName } else { $spCol.name }
                            $entries = @($spCol.tracks)
                        } else {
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
                                    try { $plMeta = $tr | ConvertFrom-Json; break } catch { [void]$_ }
                                }
                            }
                            if ($null -eq $plMeta -or $null -eq $plMeta.entries -or @($plMeta.entries).Count -eq 0) {
                                throw "Odkaz neobsahuje žádný playlist skladeb."
                            }
                            $entries = @($plMeta.entries)
                            $finalName = if (-not [string]::IsNullOrWhiteSpace($CustomName)) { $CustomName } elseif ($plMeta.title) { ([string]$plMeta.title).Trim() } else { "Stažený playlist" }
                        }

                        $State["playlistName"] = $finalName
                        $State["total"] = $entries.Count

                        $plId = "pl_" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + "_" + ([Guid]::NewGuid().ToString("N").Substring(0, 5))
                        $newPl = [PSCustomObject]@{ id = $plId; name = $finalName; songIds = [string[]]@(); createdAt = (Get-Date).ToString("o") }
                        $pls = @(Read-JsonArr $PlaylistsJsonPath) + @($newPl)
                        Write-JsonArr $PlaylistsJsonPath $pls

                        $i = 0
                        foreach ($entry in $entries) {
                            if ([bool]$State["cancelRequested"]) { break }
                            $i++
                            $State["current"] = $i
                            $eTitle = if ($entry.title) { ([string]$entry.title).Trim() } else { "Skladba $i" }
                            $eArtistSp = if ($isSpotifyCol -and $entry.artist) { ([string]$entry.artist).Trim() } else { "" }
                            $eAlbumSp = if ($isSpotifyCol -and $entry.album) { ([string]$entry.album).Trim() } else { "" }
                            $eDurSp = if ($isSpotifyCol -and $entry.duration) { [int]$entry.duration } else { 0 }
                            $eCoverSp = if ($isSpotifyCol -and $entry.coverUrl) { ([string]$entry.coverUrl).Trim() } else { "" }
                            $eTrackIdSp = if ($isSpotifyCol -and $entry.trackId) { ([string]$entry.trackId).Trim() } else { "" }

                            if ($isSpotifyCol) {
                                $qParts = @($eArtistSp, $eTitle) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
                                $eUrl = "ytsearch1:" + (($qParts -join " - ") -replace '"', '') + " official audio"
                            } else {
                                $eId = if ($entry.id) { ([string]$entry.id).Trim() } else { "" }
                                $eUrl = if ($entry.url -and ([string]$entry.url).StartsWith("http")) { [string]$entry.url } elseif ($eId) { "https://www.youtube.com/watch?v=$eId" } else { "" }
                            }
                            if ([string]::IsNullOrWhiteSpace($eUrl) -or $eTitle -eq "[Deleted video]" -or $eTitle -eq "[Private video]") {
                                $State["skipped"] = [int]$State["skipped"] + 1
                                continue
                            }
                            $State["currentTitle"] = if ($eArtistSp) { "$eArtistSp - $eTitle" } else { $eTitle }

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
                            $State["currentPid"] = $dp.Id
                            $dOut = $dp.StandardOutput.ReadToEnd()
                            $dp.WaitForExit()
                            $State["currentPid"] = 0
                            if ([bool]$State["cancelRequested"]) {
                                Remove-Item -Path $songDir -Recurse -Force -ErrorAction SilentlyContinue
                                break
                            }

                            $meta = $null
                            foreach ($ln in ($dOut -split "`r?`n")) {
                                $tr = $ln.Trim()
                                if ($tr.StartsWith("{") -and $tr.EndsWith("}")) {
                                    try { $meta = $tr | ConvertFrom-Json; break } catch { [void]$_ }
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
                            $sqDest = Join-Path $songDir "cover.jpg"
                            if ($isSpotifyCol) {
                                if ([string]::IsNullOrWhiteSpace($eCoverSp) -and -not [string]::IsNullOrWhiteSpace($eTrackIdSp)) {
                                    $tm = Get-SpotifyTrackMeta $eTrackIdSp
                                    if ($tm -and $tm.coverUrl) { $eCoverSp = $tm.coverUrl }
                                }
                                if (-not [string]::IsNullOrWhiteSpace($eCoverSp) -and (Save-ImageUrlToSquareJpeg $eCoverSp $sqDest $FfmpegDir)) {
                                    $coverRel = "/data/$songId/cover.jpg"
                                }
                            }
                            if (-not $coverRel -and $cObj) {
                                if (Convert-ImageToSquareJpeg $cObj.FullName $sqDest $FfmpegDir) {
                                    $coverRel = "/data/$songId/cover.jpg"
                                } else {
                                    $cName = "cover" + $cObj.Extension.ToLowerInvariant()
                                    Move-Item -Path $cObj.FullName -Destination (Join-Path $songDir $cName) -Force
                                    $coverRel = "/data/$songId/$cName"
                                }
                            }

                            $tTitle = $eTitle; $tArtist = ""; $tAlbum = ""; $tDur = 0
                            if ($isSpotifyCol) {
                                $tTitle = $eTitle
                                $tArtist = $eArtistSp
                                $tAlbum = $eAlbumSp
                                $tDur = $eDurSp
                            } elseif ($meta) {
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
                                    $fl = Find-SongLyric -Title $tTitle -Artist $tArtist -Album $tAlbum -Duration $tDur
                                    if ($fl -and -not [string]::IsNullOrWhiteSpace($fl.lyrics)) {
                                        $tLyrics = $fl.lyrics
                                        [System.IO.File]::WriteAllText((Join-Path $songDir "lyrics.txt"), $tLyrics, $Utf8)
                                    }
                                    if ([string]::IsNullOrWhiteSpace($tAlbum) -and $fl -and $fl.albumName) { $tAlbum = $fl.albumName }
                                } catch { [void]$_ }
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
                        if ([bool]$State["cancelRequested"]) {
                            $State["currentTitle"] = "Zrušeno"
                            $State["state"] = "cancelled"
                        } else {
                            $State["currentTitle"] = "Hotovo"
                            $State["state"] = "done"
                        }
                    } catch {
                        $State["currentPid"] = 0
                        if ([bool]$State["cancelRequested"]) {
                            $State["currentTitle"] = "Zrušeno"
                            $State["state"] = "cancelled"
                        } else {
                            $State["error"] = $_.Exception.Message
                            $State["state"] = "error"
                        }
                    }
                })
                $fnGetHttp = "function Get-HttpText { " + ${function:Get-HttpText}.ToString() + " }`n"
                $fnCleanT  = "function Get-CleanLyricsTitle { " + ${function:Get-CleanLyricsTitle}.ToString() + " }`n"
                $fnFindLrc = $fnGetHttp + $fnCleanT + "function Find-SongLyric { " + ${function:Find-SongLyric}.ToString() + " }"
                $fnCrop    = "function Convert-ImageToSquareJpeg { " + ${function:Convert-ImageToSquareJpeg}.ToString() + " }"
                $fnSpotify = @(
                    "function Test-SpotifyUrl { " + ${function:Test-SpotifyUrl}.ToString() + " }",
                    "function Resolve-SpotifyEntity { " + ${function:Resolve-SpotifyEntity}.ToString() + " }",
                    "function Get-SpotifyEmbedEntity { " + ${function:Get-SpotifyEmbedEntity}.ToString() + " }",
                    "function Get-SpotifyBestCover { " + ${function:Get-SpotifyBestCover}.ToString() + " }",
                    "function Get-SpotifyTrackMeta { " + ${function:Get-SpotifyTrackMeta}.ToString() + " }",
                    "function Get-SpotifyCollectionMeta { " + ${function:Get-SpotifyCollectionMeta}.ToString() + " }",
                    "function Save-ImageUrlToSquareJpeg { " + ${function:Save-ImageUrlToSquareJpeg}.ToString() + " }"
                ) -join "`n"

                [void]$psBg.AddArgument($plUrl).AddArgument($customPlName).AddArgument($convertMp3).AddArgument($ytdlpExe).AddArgument($ffmpegDir).AddArgument($DataDir).AddArgument($SongsJsonPath).AddArgument($PlaylistsJsonPath).AddArgument($PlImportState).AddArgument($fnFindLrc).AddArgument($fnCrop).AddArgument($fnSpotify)
                [void]$psBg.BeginInvoke()

                Send-TextResponse $stream 200 ($PlImportState | ConvertTo-Json -Compress)
                continue
            }

            # GET /api/playlist-import-status
            if ($method -eq "GET" -and $path -eq "/api/playlist-import-status") {
                Send-TextResponse $stream 200 ($PlImportState | ConvertTo-Json -Compress)
                continue
            }

            # POST /api/playlist-import-cancel
            if ($method -eq "POST" -and $path -eq "/api/playlist-import-cancel") {
                $PlImportState["cancelRequested"] = $true
                $cPid = [int]$PlImportState["currentPid"]
                if ($cPid -gt 0) {
                    try {
                        $proc = Get-Process -Id $cPid -ErrorAction SilentlyContinue
                        if ($proc -and -not $proc.HasExited) { $proc.Kill() }
                    } catch { [void]$_ }
                    $PlImportState["currentPid"] = 0
                }
                if ($PlImportState["state"] -eq "running") {
                    $PlImportState["currentTitle"] = "Ruším stahování..."
                }
                Send-TextResponse $stream 200 ($PlImportState | ConvertTo-Json -Compress)
                continue
            }

            # POST /api/playlist-import-dismiss
            if ($method -eq "POST" -and $path -eq "/api/playlist-import-dismiss") {
                if ($PlImportState["state"] -ne "running") {
                    $PlImportState["state"] = "idle"
                    $PlImportState["error"] = ""
                    $PlImportState["currentTitle"] = ""
                }
                Send-TextResponse $stream 200 ($PlImportState | ConvertTo-Json -Compress)
                continue
            }

            # ===================== BPM DETECTOR & BATCH ENDPOINTS =====================
            if ($method -eq "POST" -and ($path -eq "/api/bpm/detect" -or $path -eq "/api/auto-tag")) {
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = if (-not [string]::IsNullOrWhiteSpace($bodyJson)) { $bodyJson | ConvertFrom-Json } else { [PSCustomObject]@{} }
                $sid = if ($body.songId) { [string]$body.songId } else { "" }
                $audioFull = ""
                if ($sid) {
                    $foundS = @(Read-SongList) | Where-Object { $_.id -eq $sid } | Select-Object -First 1
                    if ($foundS -and $foundS.audioFile) {
                        $relA = (([string]$foundS.audioFile) -replace "^/", "") -replace "/", "\"
                        $audioFull = Join-Path $RootDir $relA
                    }
                }
                if ([string]::IsNullOrWhiteSpace($audioFull) -or -not (Test-Path $audioFull -PathType Leaf)) {
                    Send-TextResponse $stream 200 '{"ok":false,"bpm":null,"offsetMs":0,"confidence":0,"source":null,"error":"Audio soubor nebyl nalezen."}'
                    continue
                }
                $ffExe = Get-FfmpegExePath
                $resBpm = Invoke-AudioBpmDetection -AudioFullPath $audioFull -FfmpegExe $ffExe
                $resObj = [ordered]@{
                    ok         = [bool]$resBpm.ok
                    songId     = $sid
                    bpm        = $resBpm.bpm
                    offsetMs   = [int]$resBpm.offsetMs
                    confidence = [double]$resBpm.confidence
                    source     = $resBpm.source
                }
                if ($sid -and $body.save -and $null -ne $resBpm.bpm) {
                    $songs = @(Read-SongList)
                    $target = $songs | Where-Object { $_.id -eq $sid } | Select-Object -First 1
                    if ($target) {
                        $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                        $target | Add-Member -NotePropertyName "bpm" -NotePropertyValue ([int]$resBpm.bpm) -Force
                        $target | Add-Member -NotePropertyName "bpmOffsetMs" -NotePropertyValue ([int]$resBpm.offsetMs) -Force
                        $target | Add-Member -NotePropertyName "bpmSource" -NotePropertyValue "audio-dsp" -Force
                        $target | Add-Member -NotePropertyName "bpmVerified" -NotePropertyValue $false -Force
                        $target | Add-Member -NotePropertyName "bpmUpdatedAt" -NotePropertyValue $nowMs -Force
                        Write-SongList $songs
                        $SyncState["dataVersion"] = [int]$SyncState["dataVersion"] + 1
                    }
                }
                Send-TextResponse $stream 200 ($resObj | ConvertTo-Json -Depth 5)
                continue
            }

            if ($method -eq "POST" -and ($path -eq "/api/bpm/batch/start" -or $path -eq "/api/auto-tag-all")) {
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = if (-not [string]::IsNullOrWhiteSpace($bodyJson)) { $bodyJson | ConvertFrom-Json } else { [PSCustomObject]@{} }
                $mode = if ($body.mode -eq "all" -or $body.mode -eq "missing") { [string]$body.mode } elseif ($body.onlyMissing) { "missing" } elseif ($body.overwrite) { "all" } else { "missing" }

                if ($AutoTagState["state"] -eq "running" -or $AutoTagState["state"] -eq "paused") {
                    Send-TextResponse $stream 200 ((Get-BpmBatchStatusPayload $AutoTagState) | ConvertTo-Json -Compress)
                    continue
                }

                $allSongs = @(Read-SongList)
                $AutoTagState["state"] = "running"
                $AutoTagState["mode"] = $mode
                $AutoTagState["current"] = 0
                $AutoTagState["total"] = $allSongs.Count
                $AutoTagState["currentTitle"] = "Spouštím BPM detektor..."
                $AutoTagState["updated"] = 0
                $AutoTagState["skipped"] = 0
                $AutoTagState["failed"] = 0
                $AutoTagState["error"] = ""
                $AutoTagState["cancelRequested"] = $false
                $AutoTagState["pauseRequested"] = $false

                $ffExe = Get-FfmpegExePath

                $psTag = [PowerShell]::Create()
                $psTag.AddScript({
                    param($RootDirPath, $SongsJsonPath, $FfmpegExePath, $Mode, $State, $SyncSt, $FnDefs)
                    $ErrorActionPreference = "Stop"
                    $Utf8 = New-Object System.Text.UTF8Encoding $false
                    . ([scriptblock]::Create($FnDefs))

                    function Read-LocalSongList([string]$p) {
                        if (-not (Test-Path $p)) { return @() }
                        $raw = [System.IO.File]::ReadAllText($p, [System.Text.Encoding]::UTF8)
                        if ([string]::IsNullOrWhiteSpace($raw) -or $raw.Trim() -eq "[]") { return @() }
                        $obj = $raw | ConvertFrom-Json
                        if ($null -eq $obj) { return @() }
                        if ($obj -is [System.Array] -and $obj.Count -eq 1 -and ($obj[0] -is [System.Array])) { return @($obj[0]) }
                        return @($obj)
                    }
                    function Write-LocalSongList([string]$p, $items) {
                        $arr = @($items)
                        if ($arr.Count -eq 0) { $j = "[]" }
                        else {
                            $j = ConvertTo-Json -InputObject $arr -Depth 10 -Compress
                            if ($arr.Count -eq 1 -and -not $j.TrimStart().StartsWith("[")) { $j = "[$j]" }
                        }
                        $tmp = $p + ".tmp"
                        [System.IO.File]::WriteAllText($tmp, $j, $Utf8)
                        Move-Item -Path $tmp -Destination $p -Force
                    }

                    try {
                        $snapshotAll = @(Read-LocalSongList $SongsJsonPath)
                        $targets = if ($Mode -eq "missing") {
                            @($snapshotAll | Where-Object { $null -eq $_.bpm -or [int]($_.bpm) -le 0 })
                        } else {
                            $snapshotAll
                        }
                        $State["total"] = $targets.Count
                        $idx = 0
                        foreach ($item in $targets) {
                            while ([bool]$State["pauseRequested"] -and -not [bool]$State["cancelRequested"]) {
                                $State["state"] = "paused"
                                Start-Sleep -Milliseconds 200
                            }
                            if ([bool]$State["cancelRequested"]) { break }
                            $State["state"] = "running"

                            $idx++
                            $State["current"] = $idx
                            $sTitle = if ($item.title) { [string]$item.title } else { "Skladba $idx" }
                            $sArtist = if ($item.artist) { [string]$item.artist } else { "" }
                            $State["currentTitle"] = if ($sArtist) { "$sArtist – $sTitle" } else { $sTitle }

                            $audioFull = ""
                            if ($item.audioFile) {
                                $relA = (([string]$item.audioFile) -replace "^/", "") -replace "/", "\"
                                $audioFull = Join-Path $RootDirPath $relA
                            }
                            if ([string]::IsNullOrWhiteSpace($audioFull) -or -not (Test-Path $audioFull -PathType Leaf)) {
                                $State["skipped"] = [int]$State["skipped"] + 1
                                continue
                            }

                            try {
                                $res = Invoke-AudioBpmDetection -AudioFullPath $audioFull -FfmpegExe $FfmpegExePath
                                if ([bool]$State["cancelRequested"]) { break }
                                if ($null -ne $res.bpm -and [int]$res.bpm -gt 0) {
                                    $curSongs = @(Read-LocalSongList $SongsJsonPath)
                                    $target = $curSongs | Where-Object { $_.id -eq $item.id } | Select-Object -First 1
                                    if ($target) {
                                        $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                                        $target | Add-Member -NotePropertyName "bpm" -NotePropertyValue ([int]$res.bpm) -Force
                                        $target | Add-Member -NotePropertyName "bpmOffsetMs" -NotePropertyValue ([int]$res.offsetMs) -Force
                                        $target | Add-Member -NotePropertyName "bpmSource" -NotePropertyValue "audio-dsp" -Force
                                        $target | Add-Member -NotePropertyName "bpmVerified" -NotePropertyValue $false -Force
                                        $target | Add-Member -NotePropertyName "bpmUpdatedAt" -NotePropertyValue $nowMs -Force
                                        Write-LocalSongList $SongsJsonPath $curSongs
                                        $SyncSt["dataVersion"] = [int]$SyncSt["dataVersion"] + 1
                                        $State["updated"] = [int]$State["updated"] + 1
                                    }
                                } else {
                                    $State["skipped"] = [int]$State["skipped"] + 1
                                }
                            } catch {
                                $State["failed"] = [int]$State["failed"] + 1
                            }
                        }
                        if ([bool]$State["cancelRequested"]) {
                            $State["currentTitle"] = "Zrušeno"
                            $State["state"] = "cancelled"
                        } else {
                            $State["currentTitle"] = "Hotovo"
                            $State["state"] = "done"
                        }
                        $State["pauseRequested"] = $false
                    } catch {
                        $State["error"] = $_.Exception.Message
                        $State["state"] = "error"
                        $State["pauseRequested"] = $false
                    }
                })
                $fnDefs = @(
                    "function Get-FfmpegExePath { " + ${function:Get-FfmpegExePath}.ToString() + " }",
                    "function Invoke-AudioBpmDetection { " + ${function:Invoke-AudioBpmDetection}.ToString() + " }"
                ) -join "`n"
                [void]$psTag.AddArgument($RootDir).AddArgument($SongsJsonPath).AddArgument($ffExe).AddArgument($mode).AddArgument($AutoTagState).AddArgument($SyncState).AddArgument($fnDefs)
                [void]$psTag.BeginInvoke()

                Send-TextResponse $stream 200 ((Get-BpmBatchStatusPayload $AutoTagState) | ConvertTo-Json -Compress)
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/bpm/batch/pause") {
                if ($AutoTagState["state"] -eq "running") {
                    $AutoTagState["pauseRequested"] = $true
                    $AutoTagState["state"] = "paused"
                }
                Send-TextResponse $stream 200 ((Get-BpmBatchStatusPayload $AutoTagState) | ConvertTo-Json -Compress)
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/bpm/batch/resume") {
                if ($AutoTagState["state"] -eq "paused" -or [bool]$AutoTagState["pauseRequested"]) {
                    $AutoTagState["pauseRequested"] = $false
                    $AutoTagState["state"] = "running"
                }
                Send-TextResponse $stream 200 ((Get-BpmBatchStatusPayload $AutoTagState) | ConvertTo-Json -Compress)
                continue
            }

            if ($method -eq "GET" -and ($path -eq "/api/bpm/batch/status" -or $path -eq "/api/auto-tag-status")) {
                Send-TextResponse $stream 200 ((Get-BpmBatchStatusPayload $AutoTagState) | ConvertTo-Json -Compress)
                continue
            }

            if ($method -eq "POST" -and ($path -eq "/api/bpm/batch/cancel" -or $path -eq "/api/auto-tag-cancel")) {
                $AutoTagState["cancelRequested"] = $true
                $AutoTagState["pauseRequested"] = $false
                if ($AutoTagState["state"] -eq "running" -or $AutoTagState["state"] -eq "paused") { $AutoTagState["currentTitle"] = "Ruším detekci BPM..." }
                Send-TextResponse $stream 200 ((Get-BpmBatchStatusPayload $AutoTagState) | ConvertTo-Json -Compress)
                continue
            }

            if ($method -eq "POST" -and ($path -eq "/api/bpm/batch/dismiss" -or $path -eq "/api/auto-tag-dismiss")) {
                if ($AutoTagState["state"] -ne "running" -and $AutoTagState["state"] -ne "paused") {
                    $AutoTagState["state"] = "idle"
                    $AutoTagState["error"] = ""
                    $AutoTagState["currentTitle"] = ""
                }
                Send-TextResponse $stream 200 ((Get-BpmBatchStatusPayload $AutoTagState) | ConvertTo-Json -Compress)
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/bpm/reset-all") {
                if ($AutoTagState["state"] -eq "running" -or $AutoTagState["state"] -eq "paused") {
                    Send-TextResponse $stream 409 '{"error":"Nelze vynulovat BPM během běžící detekce."}'
                    continue
                }
                $songs = @(Read-SongList)
                $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                foreach ($s in $songs) {
                    $s | Add-Member -NotePropertyName "bpm" -NotePropertyValue $null -Force
                    $s | Add-Member -NotePropertyName "bpmVerified" -NotePropertyValue $false -Force
                    $s | Add-Member -NotePropertyName "bpmSource" -NotePropertyValue $null -Force
                    $s | Add-Member -NotePropertyName "bpmOffsetMs" -NotePropertyValue 0 -Force
                    $s | Add-Member -NotePropertyName "bpmUpdatedAt" -NotePropertyValue $nowMs -Force
                }
                Write-SongList $songs
                $SyncState["dataVersion"] = [int]$SyncState["dataVersion"] + 1
                Send-TextResponse $stream 200 (@{ ok = $true; count = $songs.Count; bpmUpdatedAt = $nowMs } | ConvertTo-Json -Compress)
                continue
            }

            # ===================== PC <-> MOBILE SYNC ENDPOINTS =====================
            if ($method -eq "GET" -and $path -eq "/api/sync/server-info") {
                $cfFound = [bool]((Get-Command cloudflared -ErrorAction SilentlyContinue) -or (Test-Path "C:\ytdlp\cloudflared.exe") -or (Test-Path (Join-Path $RootDir "cloudflared.exe")))
                $sshFound = [bool]((Get-Command ssh -ErrorAction SilentlyContinue) -or (Test-Path "C:\Windows\System32\OpenSSH\ssh.exe"))
                $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                $isBusy = ($nowMs -lt [long]$SyncState["activeTransferUntil"])
                $infoObj = [PSCustomObject]@{
                    protocol       = 2
                    enabled        = [bool]$SyncState["enabled"]
                    pin            = [string]$SyncState["pin"]
                    port           = $boundPort
                    lanBound       = $lanBound
                    lanUrls        = @(Get-LanUrlList $boundPort)
                    firewallOk     = (Test-PulseFirewallRule $boundPort)
                    tunnelState    = [string]$SyncState["tunnelState"]
                    tunnelUrl      = [string]$SyncState["tunnelUrl"]
                    tunnelProvider = [string]$SyncState["tunnelProvider"]
                    tunnelError    = [string]$SyncState["tunnelError"]
                    hasTunnelTool  = ($cfFound -or $sshFound)
                    lastSyncAt     = [string]$SyncState["lastSyncAt"]
                    lastSyncInfo   = [string]$SyncState["lastSyncInfo"]
                    dataVersion    = [int]$SyncState["dataVersion"]
                    syncBusy       = $isBusy
                }
                Send-TextResponse $stream 200 ($infoObj | ConvertTo-Json -Depth 4)
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/sync/open-firewall") {
                try {
                    $ruleName = "Pulse Sync (TCP $boundPort)"
                    $fwArgs = "advfirewall firewall add rule name=`"$ruleName`" dir=in action=allow protocol=TCP localport=$boundPort profile=private,domain,public"
                    $p = Start-Process -FilePath "netsh" -ArgumentList $fwArgs -Verb RunAs -Wait -PassThru
                    $ok = ($p.ExitCode -eq 0) -or (Test-PulseFirewallRule $boundPort)
                    Send-TextResponse $stream 200 (([PSCustomObject]@{ ok = $ok; firewallOk = (Test-PulseFirewallRule $boundPort) }) | ConvertTo-Json -Compress)
                } catch {
                    Send-TextResponse $stream 400 (([PSCustomObject]@{ ok = $false; error = "Povolení firewallu bylo zrušeno nebo selhalo: $($_.Exception.Message)" }) | ConvertTo-Json -Compress)
                }
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/sync/toggle") {
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = if (-not [string]::IsNullOrWhiteSpace($bodyJson)) { $bodyJson | ConvertFrom-Json } else { [PSCustomObject]@{} }
                if ($null -ne $body.enabled) {
                    $SyncState["enabled"] = [bool]$body.enabled
                    if ($SyncState["enabled"] -and [string]::IsNullOrWhiteSpace($SyncState["pin"])) {
                        $SyncState["pin"] = Get-RandomSyncPin
                    }
                    if (-not $SyncState["enabled"]) {
                        Close-SyncTunnel
                    }
                }
                if ($body.regeneratePin) {
                    $SyncState["pin"] = Get-RandomSyncPin
                }
                $infoObj = [PSCustomObject]@{
                    enabled        = [bool]$SyncState["enabled"]
                    pin            = [string]$SyncState["pin"]
                    port           = $boundPort
                    lanBound       = $lanBound
                    lanUrls        = @(Get-LanUrlList $boundPort)
                    firewallOk     = (Test-PulseFirewallRule $boundPort)
                    tunnelState    = [string]$SyncState["tunnelState"]
                    tunnelUrl      = [string]$SyncState["tunnelUrl"]
                    tunnelProvider = [string]$SyncState["tunnelProvider"]
                    tunnelError    = [string]$SyncState["tunnelError"]
                    lastSyncAt     = [string]$SyncState["lastSyncAt"]
                    lastSyncInfo   = [string]$SyncState["lastSyncInfo"]
                    dataVersion    = [int]$SyncState["dataVersion"]
                }
                Send-TextResponse $stream 200 ($infoObj | ConvertTo-Json -Depth 4)
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/sync/tunnel/start") {
                if (-not [bool]$SyncState["enabled"]) {
                    $SyncState["enabled"] = $true
                    if ([string]::IsNullOrWhiteSpace($SyncState["pin"])) { $SyncState["pin"] = Get-RandomSyncPin }
                }
                Open-SyncTunnel $boundPort
                $tObj = [PSCustomObject]@{
                    enabled        = [bool]$SyncState["enabled"]
                    pin            = [string]$SyncState["pin"]
                    tunnelState    = [string]$SyncState["tunnelState"]
                    tunnelUrl      = [string]$SyncState["tunnelUrl"]
                    tunnelProvider = [string]$SyncState["tunnelProvider"]
                    tunnelError    = [string]$SyncState["tunnelError"]
                }
                Send-TextResponse $stream 200 ($tObj | ConvertTo-Json -Depth 4)
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/sync/tunnel/stop") {
                Close-SyncTunnel
                $tObj = [PSCustomObject]@{
                    tunnelState = [string]$SyncState["tunnelState"]
                    tunnelUrl   = ""
                }
                Send-TextResponse $stream 200 ($tObj | ConvertTo-Json -Compress)
                continue
            }

            # ===================== SYNC V2 ENDPOINTS (ATOMIC + TIMESTAMPED) =====================
            if ($method -eq "GET" -and ($path -eq "/api/sync/v2/ping" -or $path -eq "/api/sync/ping")) {
                $reqPin = if ($req.Headers.ContainsKey("x-sync-pin")) { ([string]$req.Headers["x-sync-pin"]).Trim() }
                          elseif ($req.Query -and $req.Query.ContainsKey("pin")) { ([string]$req.Query["pin"]).Trim() }
                          else { "" }
                $pinValid = (-not [string]::IsNullOrWhiteSpace($SyncState["pin"])) -and ($reqPin -eq [string]$SyncState["pin"])
                $sCount = Get-CachedJsonArrayCount $SongsJsonPath
                $pCount = Get-CachedJsonArrayCount $PlaylistsJsonPath
                $pingObj = [PSCustomObject]@{
                    ok            = $true
                    protocol      = 2
                    app           = "Pulse Desktop"
                    deviceId      = "desktop"
                    pinValid      = $pinValid
                    songCount     = $sCount
                    playlistCount = $pCount
                    serverTime    = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                }
                Send-TextResponse $stream 200 ($pingObj | ConvertTo-Json -Compress)
                continue
            }

            if ($method -eq "GET" -and $path -eq "/api/sync/v2/manifest") {
                $client.SendTimeout = 120000
                $SyncState["activeTransferUntil"] = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + 45000
                $songsArr = @(Read-SongList)
                $enriched = New-Object System.Collections.Generic.List[object]
                foreach ($s in $songsArr) {
                    if ($null -eq $s -or -not $s.id) { continue }
                    $aSize = [long]0
                    $cSize = [long]0
                    $iSize = [long]0
                    if ($s.audioFile) {
                        $aRel = (([string]$s.audioFile) -replace "^/", "") -replace "/", "\"
                        $aPath = Join-Path $RootDir $aRel
                        if (Test-Path $aPath -PathType Leaf) { $aSize = (Get-Item $aPath).Length }
                    }
                    if ($s.coverFile) {
                        $cRel = (([string]$s.coverFile) -replace "^/", "") -replace "/", "\"
                        $cPath = Join-Path $RootDir $cRel
                        if (Test-Path $cPath -PathType Leaf) { $cSize = (Get-Item $cPath).Length }
                    }
                    $instFileVal = if ((Test-JsonProp $s "instrumentalFile") -and $s.instrumentalFile) { [string]$s.instrumentalFile } else { $null }
                    if ($instFileVal) {
                        $iRel = ($instFileVal -replace "^/", "") -replace "/", "\"
                        $iPath = Join-Path $RootDir $iRel
                        if (Test-Path $iPath -PathType Leaf) { $iSize = (Get-Item $iPath).Length }
                    }
                    $instTsVal = if ((Test-JsonProp $s "instrumentalUpdatedAt") -and $null -ne $s.instrumentalUpdatedAt) { [long]$s.instrumentalUpdatedAt } else { 0L }
                    $enriched.Add([PSCustomObject]@{
                        id                    = [string]$s.id
                        title                 = if ($s.title) { [string]$s.title } else { "" }
                        artist                = if ($s.artist) { [string]$s.artist } else { "" }
                        album                 = if ($s.album) { [string]$s.album } else { "" }
                        lyricVersions         = @($s.lyricVersions | Where-Object { $_ })
                        lyrics                = if ($s.lyrics) { [string]$s.lyrics } else { "" }
                        favorite              = if ($null -ne $s.favorite) { [bool]$s.favorite } else { $false }
                        metaUpdatedAt         = if ((Test-JsonProp $s "metaUpdatedAt") -and $null -ne $s.metaUpdatedAt) { [long]$s.metaUpdatedAt } else { 0L }
                        coverUpdatedAt        = if ((Test-JsonProp $s "coverUpdatedAt") -and $null -ne $s.coverUpdatedAt) { [long]$s.coverUpdatedAt } else { 0L }
                        instrumentalUpdatedAt = $instTsVal
                        bpm                   = ConvertTo-ValidBpm $s.bpm
                        bpmVerified           = if (Test-JsonProp $s "bpmVerified") { [bool]$s.bpmVerified } else { $false }
                        bpmSource             = if ((Test-JsonProp $s "bpmSource") -and $s.bpmSource) { [string]$s.bpmSource } else { $null }
                        bpmOffsetMs           = if ((Test-JsonProp $s "bpmOffsetMs") -and $null -ne $s.bpmOffsetMs) { [Math]::Max(0, [int]$s.bpmOffsetMs) } else { 0 }
                        bpmUpdatedAt          = if ((Test-JsonProp $s "bpmUpdatedAt") -and $null -ne $s.bpmUpdatedAt) { [long]$s.bpmUpdatedAt } else { 0L }
                        audioFile             = if ($s.audioFile) { [string]$s.audioFile } else { $null }
                        coverFile             = if ($s.coverFile) { [string]$s.coverFile } else { $null }
                        instrumentalFile      = $instFileVal
                        audioSize             = $aSize
                        coverSize             = $cSize
                        instrumentalSize      = $iSize
                        createdAt             = if ($s.createdAt) { [string]$s.createdAt } else { "" }
                    })
                }
                $songsJson = if ($enriched.Count -eq 0) { "[]" } else {
                    $j = ConvertTo-Json -InputObject ($enriched.ToArray()) -Depth 6 -Compress
                    if ($enriched.Count -eq 1 -and -not $j.TrimStart().StartsWith("[")) { "[$j]" } else { $j }
                }
                $plRaw = (Get-CachedJsonText $PlaylistsJsonPath "[]").Trim()
                if ([string]::IsNullOrWhiteSpace($plRaw) -or -not $plRaw.StartsWith("[")) { $plRaw = "[]" }
                $statsRaw = (Get-CachedJsonText $StatsJsonPath "{}").Trim()
                if ([string]::IsNullOrWhiteSpace($statsRaw) -or -not $statsRaw.StartsWith("{")) { $statsRaw = "{}" }
                $manifestJson = "{`"protocol`":2,`"deviceId`":`"desktop`",`"songs`":$songsJson,`"playlists`":$plRaw,`"stats`":$statsRaw}"
                Send-TextResponse $stream 200 $manifestJson
                continue
            }

            if ($method -eq "GET" -and $path -match "^/api/sync/v2/file/([a-zA-Z0-9_-]+)/(.+)$") {
                $id = $Matches[1]
                $rawName = [System.Uri]::UnescapeDataString($Matches[2])
                $fileName = [System.IO.Path]::GetFileName($rawName)
                if ([string]::IsNullOrWhiteSpace($fileName) -or $fileName -match "[\\/]") {
                    Send-TextResponse $stream 400 '{"error":"Neplatný název souboru"}'
                    continue
                }
                $filePath = Join-Path (Join-Path $DataDir $id) $fileName
                $client.SendTimeout = 240000
                $SyncState["activeTransferUntil"] = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + 60000
                Send-FileResponse $stream $req $filePath 240000
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/sync/v2/upload-song") {
                $SyncState["activeTransferUntil"] = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + 45000
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json
                $sid = if ($body.id -and ([string]$body.id) -match "^[a-zA-Z0-9_-]+$") { [string]$body.id } else { "song_" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + "_" + ([Guid]::NewGuid().ToString("N").Substring(0, 6)) }
                $songDir = Join-Path $DataDir $sid
                if (-not (Test-Path $songDir)) { New-Item -ItemType Directory -Path $songDir -Force | Out-Null }

                $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                $lyrics = if ($body.lyrics) { [string]$body.lyrics } else { "" }
                $favVal = if ($null -ne $body.favorite) { [bool]$body.favorite } else { $false }
                $inMetaTs = if ((Test-JsonProp $body "metaUpdatedAt") -and $null -ne $body.metaUpdatedAt) { [long]$body.metaUpdatedAt } else { $nowMs }
                $inCoverTs = if ((Test-JsonProp $body "coverUpdatedAt") -and $null -ne $body.coverUpdatedAt) { [long]$body.coverUpdatedAt } else { 0L }
                $inInstTs = if ((Test-JsonProp $body "instrumentalUpdatedAt") -and $null -ne $body.instrumentalUpdatedAt) { [long]$body.instrumentalUpdatedAt } else { 0L }

                $bpmVal = ConvertTo-ValidBpm $body.bpm
                $bpmVerifiedVal = if (Test-JsonProp $body "bpmVerified") { [bool]$body.bpmVerified } else { $null -ne $bpmVal }
                $bpmSourceVal = if ($null -ne $bpmVal) { if ($body.bpmSource) { [string]$body.bpmSource } else { "manual" } } else { $null }
                $bpmOffsetVal = if ((Test-JsonProp $body "bpmOffsetMs") -and $null -ne $body.bpmOffsetMs) { [Math]::Max(0, [int]$body.bpmOffsetMs) } else { 0 }
                $bpmUpdatedVal = if ((Test-JsonProp $body "bpmUpdatedAt") -and $null -ne $body.bpmUpdatedAt -and [long]$body.bpmUpdatedAt -gt 0) { [long]$body.bpmUpdatedAt } elseif ($null -ne $bpmVal) { $nowMs } else { 0L }

                $songs = @(Read-SongList)
                $existing = $songs | Where-Object { $_.id -eq $sid } | Select-Object -First 1
                if ($existing) {
                    if ($body.lyricVersions) { Merge-LyricVersions $existing $body.lyricVersions }
                    $exMetaTs = if ((Test-JsonProp $existing "metaUpdatedAt") -and $null -ne $existing.metaUpdatedAt) { [long]$existing.metaUpdatedAt } else { 0L }
                    if ($inMetaTs -ge $exMetaTs) {
                        if ($body.title) { $existing.title = ([string]$body.title).Trim() }
                        if ($null -ne $body.artist) { $existing.artist = ([string]$body.artist).Trim() }
                        if ($null -ne $body.album) { $existing.album = ([string]$body.album).Trim() }
                        if ($null -ne $body.lyrics) {
                            $existing.lyrics = $lyrics
                            if (-not [string]::IsNullOrWhiteSpace($lyrics)) {
                                [System.IO.File]::WriteAllText((Join-Path $songDir "lyrics.txt"), $lyrics, $Utf8NoBom)
                            }
                        }
                        $existing | Add-Member -NotePropertyName "favorite" -NotePropertyValue $favVal -Force
                        $existing | Add-Member -NotePropertyName "metaUpdatedAt" -NotePropertyValue $inMetaTs -Force
                    }
                    $exBpmTs = if ((Test-JsonProp $existing "bpmUpdatedAt") -and $null -ne $existing.bpmUpdatedAt) { [long]$existing.bpmUpdatedAt } else { 0L }
                    if ($bpmUpdatedVal -gt $exBpmTs -or ($bpmUpdatedVal -eq $exBpmTs -and $null -ne $bpmVal)) {
                        $existing | Add-Member -NotePropertyName "bpm" -NotePropertyValue $bpmVal -Force
                        $existing | Add-Member -NotePropertyName "bpmVerified" -NotePropertyValue $bpmVerifiedVal -Force
                        $existing | Add-Member -NotePropertyName "bpmSource" -NotePropertyValue $bpmSourceVal -Force
                        $existing | Add-Member -NotePropertyName "bpmOffsetMs" -NotePropertyValue $bpmOffsetVal -Force
                        $existing | Add-Member -NotePropertyName "bpmUpdatedAt" -NotePropertyValue $bpmUpdatedVal -Force
                    }
                    Write-SongList $songs
                    $SyncState["dataVersion"] = [int]$SyncState["dataVersion"] + 1
                    Send-TextResponse $stream 200 ($existing | ConvertTo-Json -Depth 10)
                } else {
                    if (-not [string]::IsNullOrWhiteSpace($lyrics)) {
                        [System.IO.File]::WriteAllText((Join-Path $songDir "lyrics.txt"), $lyrics, $Utf8NoBom)
                    }
                    $newSong = [PSCustomObject]@{
                        id             = $sid
                        title          = if ($body.title) { ([string]$body.title).Trim() } else { "Bez názvu" }
                        artist         = if ($body.artist) { ([string]$body.artist).Trim() } else { "" }
                        album          = if ($body.album) { ([string]$body.album).Trim() } else { "" }
                        lyrics         = $lyrics
                        favorite       = $favVal
                        bpm            = $bpmVal
                        bpmVerified    = $bpmVerifiedVal
                        bpmSource      = $bpmSourceVal
                        bpmOffsetMs    = $bpmOffsetVal
                        bpmUpdatedAt   = $bpmUpdatedVal
                        metaUpdatedAt         = $inMetaTs
                        coverUpdatedAt        = $inCoverTs
                        instrumentalFile      = $null
                        instrumentalUpdatedAt = $inInstTs
                        audioFile             = $null
                        coverFile             = $null
                        createdAt             = if ($body.createdAt) { [string]$body.createdAt } else { (Get-Date).ToString("o") }
                    }
                    if ($body.lyricVersions) { Merge-LyricVersions $newSong $body.lyricVersions }
                    $songs = @($newSong) + $songs
                    Write-SongList $songs
                    $SyncState["dataVersion"] = [int]$SyncState["dataVersion"] + 1
                    Send-TextResponse $stream 201 ($newSong | ConvertTo-Json -Depth 10)
                }
                continue
            }

            if ($method -eq "POST" -and $path -match "^/api/sync/v2/upload-file/([a-zA-Z0-9_-]+)/(audio|cover|instrumental)$") {
                $sid = $Matches[1]
                $kind = $Matches[2]
                $client.ReceiveTimeout = 240000
                $SyncState["activeTransferUntil"] = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() + 60000
                $songs = @(Read-SongList)
                $target = $songs | Where-Object { $_.id -eq $sid } | Select-Object -First 1
                if ($null -eq $target) {
                    Send-TextResponse $stream 404 '{"error":"Písnička na PC nenalezena"}'
                    continue
                }
                $origName = if ($req.Headers.ContainsKey("x-filename")) { $req.Headers["x-filename"] } else { "" }
                $defaultExt = if ($kind -eq "cover") { ".jpg" } else { ".mp3" }
                $ext = Get-SafeExtension $origName $defaultExt
                $songDir = Join-Path $DataDir $sid
                if (-not (Test-Path $songDir)) { New-Item -ItemType Directory -Path $songDir -Force | Out-Null }
                $savedName = "$kind$ext"
                $destPath = Join-Path $songDir $savedName
                $resSave = Save-BodyToFileAtomic $stream $req $destPath
                if (-not $resSave.ok) {
                    $errMsg = "Nekompletní přenos souboru ($($resSave.written)/$($resSave.expected) B)"
                    Send-TextResponse $stream 400 ((@{ ok = $false; error = $errMsg }) | ConvertTo-Json -Compress)
                    continue
                }
                $nowMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                $headerTs = 0L
                if ($req.Headers.ContainsKey("x-updated-at")) { [void][long]::TryParse([string]$req.Headers["x-updated-at"], [ref]$headerTs) }
                $finalTs = if ($headerTs -gt 0L) { $headerTs } else { $nowMs }
                $relUrl = "/data/$sid/$savedName"
                if ($kind -eq "audio") {
                    $target.audioFile = $relUrl
                } elseif ($kind -eq "instrumental") {
                    Get-ChildItem -Path $songDir -Filter "instrumental.*" -File -ErrorAction SilentlyContinue | Where-Object { $_.FullName -ne $destPath } | ForEach-Object {
                        Remove-Item $_.FullName -Force -ErrorAction SilentlyContinue
                    }
                    $target | Add-Member -NotePropertyName "instrumentalFile" -NotePropertyValue $relUrl -Force
                    $target | Add-Member -NotePropertyName "instrumentalUpdatedAt" -NotePropertyValue $finalTs -Force
                } else {
                    $target.coverFile = $relUrl
                    $target | Add-Member -NotePropertyName "coverUpdatedAt" -NotePropertyValue $finalTs -Force
                }
                $target | Add-Member -NotePropertyName "metaUpdatedAt" -NotePropertyValue $nowMs -Force
                Write-SongList $songs
                $SyncState["dataVersion"] = [int]$SyncState["dataVersion"] + 1
                $resp = [PSCustomObject]@{ ok = $true; size = [long]$resSave.written; song = $target }
                Send-TextResponse $stream 200 ($resp | ConvertTo-Json -Depth 10)
                continue
            }

            if ($method -eq "POST" -and $path -eq "/api/sync/v2/commit-meta") {
                $client.ReceiveTimeout = 120000
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                $body = $bodyJson | ConvertFrom-Json

                if ($null -ne $body.songUpdates) {
                    $songs = @(Read-SongList)
                    $songMap = @{}
                    foreach ($s in $songs) { $songMap[$s.id] = $s }
                    $changed = $false
                    foreach ($upd in @($body.songUpdates)) {
                        if (-not $upd.id -or -not $songMap.ContainsKey([string]$upd.id)) { continue }
                        $t = $songMap[[string]$upd.id]
                        if ($upd.lyricVersions) { Merge-LyricVersions $t $upd.lyricVersions; $changed = $true }
                        $inMetaTs = if ((Test-JsonProp $upd "metaUpdatedAt") -and $null -ne $upd.metaUpdatedAt) { [long]$upd.metaUpdatedAt } else { 0L }
                        $curMetaTs = if ((Test-JsonProp $t "metaUpdatedAt") -and $null -ne $t.metaUpdatedAt) { [long]$t.metaUpdatedAt } else { 0L }
                        if ($inMetaTs -ge $curMetaTs -and ($inMetaTs -gt 0 -or $curMetaTs -eq 0)) {
                            if ((Test-JsonProp $upd "title") -and $upd.title) { $t.title = ([string]$upd.title).Trim(); $changed = $true }
                            if (Test-JsonProp $upd "artist") { $t.artist = ([string]$upd.artist).Trim(); $changed = $true }
                            if (Test-JsonProp $upd "album") { $t.album = ([string]$upd.album).Trim(); $changed = $true }
                            if (Test-JsonProp $upd "favorite") { $t | Add-Member -NotePropertyName "favorite" -NotePropertyValue ([bool]$upd.favorite) -Force; $changed = $true }
                            if ((Test-JsonProp $upd "lyrics") -and $null -ne $upd.lyrics) {
                                $t.lyrics = [string]$upd.lyrics
                                $sDir = Join-Path $DataDir $t.id
                                if (-not (Test-Path $sDir)) { New-Item -ItemType Directory -Path $sDir -Force | Out-Null }
                                if ([string]::IsNullOrWhiteSpace($t.lyrics)) {
                                    $lp = Join-Path $sDir "lyrics.txt"
                                    if (Test-Path $lp) { Remove-Item $lp -Force -ErrorAction SilentlyContinue }
                                } else {
                                    [System.IO.File]::WriteAllText((Join-Path $sDir "lyrics.txt"), $t.lyrics, $Utf8NoBom)
                                }
                                $changed = $true
                            }
                            if ($inMetaTs -gt $curMetaTs) {
                                $t | Add-Member -NotePropertyName "metaUpdatedAt" -NotePropertyValue $inMetaTs -Force
                                $changed = $true
                            }
                        }
                        if (Test-JsonProp $upd "bpm") {
                            $inBpm = ConvertTo-ValidBpm $upd.bpm
                            $inTs = if ((Test-JsonProp $upd "bpmUpdatedAt") -and $null -ne $upd.bpmUpdatedAt) { [long]$upd.bpmUpdatedAt } else { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
                            $curTs = if ((Test-JsonProp $t "bpmUpdatedAt") -and $null -ne $t.bpmUpdatedAt) { [long]$t.bpmUpdatedAt } else { 0L }
                            if ($inTs -ge $curTs) {
                                $inVer = if (Test-JsonProp $upd "bpmVerified") { [bool]$upd.bpmVerified } else { $null -ne $inBpm }
                                $inSrc = if ($null -ne $inBpm) { if ($upd.bpmSource) { [string]$upd.bpmSource } else { "manual" } } else { $null }
                                $inOff = if ((Test-JsonProp $upd "bpmOffsetMs") -and $null -ne $upd.bpmOffsetMs) { [Math]::Max(0, [int]$upd.bpmOffsetMs) } else { 0 }
                                $t | Add-Member -NotePropertyName "bpm" -NotePropertyValue $inBpm -Force
                                $t | Add-Member -NotePropertyName "bpmVerified" -NotePropertyValue $inVer -Force
                                $t | Add-Member -NotePropertyName "bpmSource" -NotePropertyValue $inSrc -Force
                                $t | Add-Member -NotePropertyName "bpmOffsetMs" -NotePropertyValue $inOff -Force
                                $t | Add-Member -NotePropertyName "bpmUpdatedAt" -NotePropertyValue $inTs -Force
                                $changed = $true
                            }
                        }
                        if (((Test-JsonProp $upd "instrumentalDeleted") -and $upd.instrumentalDeleted) -or ((Test-JsonProp $upd "instrumentalFile") -and $null -eq $upd.instrumentalFile)) {
                            $inInstTs = if ((Test-JsonProp $upd "instrumentalUpdatedAt") -and $null -ne $upd.instrumentalUpdatedAt) { [long]$upd.instrumentalUpdatedAt } else { 0L }
                            $curInstTs = if ((Test-JsonProp $t "instrumentalUpdatedAt") -and $null -ne $t.instrumentalUpdatedAt) { [long]$t.instrumentalUpdatedAt } else { 0L }
                            if ($inInstTs -gt $curInstTs) {
                                $iDir = Join-Path $DataDir $t.id
                                if (Test-Path $iDir -PathType Container) {
                                    Get-ChildItem -Path $iDir -Filter "instrumental.*" -File -ErrorAction SilentlyContinue | ForEach-Object {
                                        Remove-Item $_.FullName -Force -ErrorAction SilentlyContinue
                                    }
                                }
                                $t | Add-Member -NotePropertyName "instrumentalFile" -NotePropertyValue $null -Force
                                $t | Add-Member -NotePropertyName "instrumentalUpdatedAt" -NotePropertyValue $inInstTs -Force
                                $changed = $true
                            }
                        }
                    }
                    if ($changed) { Write-SongList $songs }
                }
                if ($null -ne $body.playlists) {
                    Write-PlaylistList @($body.playlists)
                }
                if ($null -ne $body.stats) {
                    $stJson = ConvertTo-Json -InputObject $body.stats -Depth 10
                    $tmpSt = $StatsJsonPath + ".tmp"
                    [System.IO.File]::WriteAllText($tmpSt, $stJson, $Utf8NoBom)
                    Move-Item -Path $tmpSt -Destination $StatsJsonPath -Force
                }
                $SyncState["lastSyncAt"] = (Get-Date).ToString("o")
                $SyncState["lastSyncInfo"] = if ($body.summary) { [string]$body.summary } else { "Synchronizace v2 dokončena" }
                $SyncState["dataVersion"] = [int]$SyncState["dataVersion"] + 1
                $SyncState["activeTransferUntil"] = [long]0
                Send-TextResponse $stream 200 '{"ok":true,"protocol":2}'
                continue
            }

            # GET /api/stats
            if ($method -eq "GET" -and $path -eq "/api/stats") {
                $raw = "{}"
                if (Test-Path $StatsJsonPath) {
                    $raw = [System.IO.File]::ReadAllText($StatsJsonPath, [System.Text.Encoding]::UTF8)
                    if ([string]::IsNullOrWhiteSpace($raw)) { $raw = "{}" }
                }
                Send-TextResponse $stream 200 $raw
                continue
            }

            # PUT /api/stats (atomic write for listening minutes & play counts)
            if ($method -eq "PUT" -and $path -eq "/api/stats") {
                $bodyBytes = Read-BodyBuffer $stream $req
                $bodyJson = [System.Text.Encoding]::UTF8.GetString($bodyBytes)
                if ([string]::IsNullOrWhiteSpace($bodyJson)) { $bodyJson = "{}" }
                $null = $bodyJson | ConvertFrom-Json
                $tmpStats = $StatsJsonPath + ".tmp"
                [System.IO.File]::WriteAllText($tmpStats, $bodyJson, $Utf8NoBom)
                Move-Item -Path $tmpStats -Destination $StatsJsonPath -Force
                Send-TextResponse $stream 200 $bodyJson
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
                $bodyBytes = Read-BodyBuffer $stream $req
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

            # GET /api/storage-info & POST /api/storage-cleanup (safe orphan file cleaner)
            if (($method -eq "GET" -and $path -eq "/api/storage-info") -or ($method -eq "POST" -and $path -eq "/api/storage-cleanup")) {
                $isCleanup = ($method -eq "POST")
                if ($isCleanup -and $PlImportState.state -eq "running") {
                    Send-TextResponse $stream 409 (ConvertTo-Json -InputObject @{ error = "Počkej na dokončení stahování playlistu." } -Compress)
                    continue
                }
                $songsArr = Read-SongList
                $validIds = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
                $refPaths = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
                foreach ($s in $songsArr) {
                    if ($s.id) { [void]$validIds.Add([string]$s.id) }
                    foreach ($fUrl in @($s.audioFile, $s.coverFile, $s.instrumentalFile)) {
                        if ($fUrl) {
                            $rel = (([string]$fUrl) -replace "^/?data/", "") -replace "\\", "/"
                            if (-not [string]::IsNullOrWhiteSpace($rel)) { [void]$refPaths.Add($rel.TrimStart("/")) }
                        }
                    }
                }
                $cutoffUtc = [DateTime]::UtcNow.AddSeconds(-60)
                $stageCutoffUtc = [DateTime]::UtcNow.AddMinutes(-5)
                [long]$totalBytes = 0; [long]$audioBytes = 0; [long]$coverBytes = 0
                [long]$orphanBytes = 0; [int]$orphanCount = 0
                [long]$freedBytes = 0; [int]$deletedCount = 0
                $orphanFiles = New-Object 'System.Collections.Generic.List[System.IO.FileInfo]'
                $orphanDirs = New-Object 'System.Collections.Generic.List[string]'

                if (Test-Path $DataDir -PathType Container) {
                    foreach ($topFile in (Get-ChildItem -Path $DataDir -File -ErrorAction SilentlyContinue)) {
                        $totalBytes += $topFile.Length
                    }
                    foreach ($sub in (Get-ChildItem -Path $DataDir -Directory -ErrorAction SilentlyContinue)) {
                        $dName = $sub.Name
                        if ($dName -in @("translations","_backups","_trash")) {
                            foreach ($tf in (Get-ChildItem -Path $sub.FullName -File -Recurse -ErrorAction SilentlyContinue)) { $totalBytes += $tf.Length }
                            continue
                        }
                        if ($dName -ieq "_staging") {
                            foreach ($sf in (Get-ChildItem -Path $sub.FullName -File -Recurse -ErrorAction SilentlyContinue)) {
                                $totalBytes += $sf.Length
                                if ($sf.LastWriteTimeUtc -lt $stageCutoffUtc) {
                                    $orphanFiles.Add($sf); $orphanCount++; $orphanBytes += $sf.Length
                                }
                            }
                            continue
                        }
                        $dirFiles = @(Get-ChildItem -Path $sub.FullName -File -Recurse -ErrorAction SilentlyContinue)
                        $isKnownSong = $validIds.Contains($dName)
                        $hasRecent = $false
                        foreach ($df in $dirFiles) { if ($df.LastWriteTimeUtc -ge $cutoffUtc) { $hasRecent = $true; break } }
                        foreach ($df in $dirFiles) {
                            $totalBytes += $df.Length
                            $ext = $df.Extension.ToLowerInvariant()
                            if ($ext -in @(".mp3",".m4a",".wav",".ogg",".flac",".opus",".webm",".aac")) { $audioBytes += $df.Length }
                            elseif ($ext -in @(".jpg",".jpeg",".png",".webp",".gif")) { $coverBytes += $df.Length }
                            $relKey = ($df.FullName.Substring($DataDir.Length).TrimStart("\","/") -replace "\\", "/")
                            $isOrphan = $false
                            if (-not $isKnownSong) {
                                if (-not $hasRecent) { $isOrphan = $true }
                            } elseif (-not $refPaths.Contains($relKey) -and $df.LastWriteTimeUtc -lt $cutoffUtc) {
                                $isOrphan = $true
                            }
                            if ($isOrphan) { $orphanFiles.Add($df); $orphanCount++; $orphanBytes += $df.Length }
                        }
                        if (-not $isKnownSong -and -not $hasRecent) { $orphanDirs.Add($sub.FullName) }
                    }
                }

                if ($isCleanup) {
                    foreach ($of in $orphanFiles) {
                        try {
                            $len = $of.Length
                            Remove-Item -LiteralPath $of.FullName -Force -ErrorAction Stop
                            $deletedCount++; $freedBytes += $len
                            $totalBytes = [Math]::Max(0L, $totalBytes - $len)
                            $ext = $of.Extension.ToLowerInvariant()
                            if ($ext -in @(".mp3",".m4a",".wav",".ogg",".flac",".opus",".webm",".aac")) { $audioBytes = [Math]::Max(0L, $audioBytes - $len) }
                            elseif ($ext -in @(".jpg",".jpeg",".png",".webp",".gif")) { $coverBytes = [Math]::Max(0L, $coverBytes - $len) }
                        } catch { [void]$_ }
                    }
                    foreach ($od in $orphanDirs) {
                        try {
                            if ((Test-Path $od) -and @(Get-ChildItem -Path $od -Force -ErrorAction SilentlyContinue).Count -eq 0) {
                                Remove-Item -LiteralPath $od -Force -ErrorAction SilentlyContinue
                            }
                        } catch { [void]$_ }
                    }
                    if (Test-Path $StagingRoot) {
                        foreach ($sd in @(Get-ChildItem -Path $StagingRoot -Directory -ErrorAction SilentlyContinue)) {
                            try {
                                if (@(Get-ChildItem -Path $sd.FullName -Force -ErrorAction SilentlyContinue).Count -eq 0) {
                                    Remove-Item -LiteralPath $sd.FullName -Force -ErrorAction SilentlyContinue
                                }
                            } catch { [void]$_ }
                        }
                    }
                    $orphanCount = [Math]::Max(0, $orphanCount - $deletedCount)
                    $orphanBytes = [Math]::Max(0L, $orphanBytes - $freedBytes)
                }

                $payload = @{
                    totalBytes   = $totalBytes
                    audioBytes   = $audioBytes
                    coverBytes   = $coverBytes
                    orphanCount  = $orphanCount
                    orphanBytes  = $orphanBytes
                    deletedCount = $deletedCount
                    freedBytes   = $freedBytes
                    songCount    = $songsArr.Count
                }
                Send-TextResponse $stream 200 (ConvertTo-Json -InputObject $payload -Depth 4 -Compress)
                continue
            }

            # POST /api/translate (fast deduplicated single-batch translation + per-song disk cache)
            if ($method -eq "POST" -and $path -eq "/api/translate") {
                $bodyBytes = Read-BodyBuffer $stream $req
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

                # Deduplicate repeated lines case-insensitively and ALWAYS send lowercase so Google Translate
                # never treats Title-Case / ALL-CAPS / capitalized words as untranslatable proper nouns
                $uniqueLowerList = New-Object System.Collections.ArrayList
                $uniqueMap = @{}
                foreach ($line in $inputLines) {
                    $trimmed = $line.Trim()
                    if (-not [string]::IsNullOrWhiteSpace($trimmed)) {
                        $low = $trimmed.ToLowerInvariant()
                        if (-not $uniqueMap.ContainsKey($low)) {
                            $uniqueMap[$low] = $uniqueLowerList.Count
                            [void]$uniqueLowerList.Add($low)
                        }
                    }
                }

                [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
                $wc = New-Object System.Net.WebClient
                $wc.Encoding = [System.Text.Encoding]::UTF8
                $detectedLangBox = @{ lang = "" }

                $translateRawWithUrl = {
                    param([string]$url, [string]$text)
                    $wc.Headers["Content-Type"] = "application/x-www-form-urlencoded; charset=utf-8"
                    $wc.Headers["User-Agent"] = "Mozilla/5.0"
                    $postData = "q=" + [System.Uri]::EscapeDataString($text)
                    $respRaw = $wc.UploadString($url, "POST", $postData)
                    $parsed = $respRaw | ConvertFrom-Json
                    if ([string]::IsNullOrWhiteSpace($detectedLangBox.lang) -and $parsed.Count -gt 2 -and $parsed[2] -is [string]) {
                        $cand = ([string]$parsed[2]).Trim().ToLowerInvariant()
                        if ($cand -match "^[a-z]{2,5}(-[a-z]{2,4})?$" -and $cand -ne $targetLang) {
                            $detectedLangBox.lang = $cand
                        }
                    }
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
                    param([string]$url, [string[]]$chunk)
                    if ($chunk.Count -eq 0) { return @() }
                    $joined = ($chunk -join "`n")
                    $trJoined = & $translateRawWithUrl $url $joined
                    $splitRes = @($trJoined -split "`r?`n")
                    if ($splitRes.Count -eq $chunk.Count) {
                        return $splitRes
                    }
                    if ($chunk.Count -eq 1) {
                        return @(($trJoined -replace "`r?`n", " ").Trim())
                    }
                    $mid = [int][Math]::Floor($chunk.Count / 2)
                    $left = & $translateBatchRecursive $url @($chunk[0..($mid - 1)])
                    $right = & $translateBatchRecursive $url @($chunk[$mid..($chunk.Count - 1)])
                    return @($left) + @($right)
                }

                $runBatchedTranslate = {
                    param([string]$sl, [string[]]$items)
                    $url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=$sl&tl=$targetLang&dt=t"
                    $outArr = New-Object System.Collections.ArrayList
                    $curBatch = New-Object System.Collections.ArrayList
                    $curChars = 0
                    foreach ($uLine in $items) {
                        if ($curBatch.Count -gt 0 -and ($curChars + $uLine.Length + 1) -gt 3600) {
                            $resChunk = & $translateBatchRecursive $url ([string[]]@($curBatch))
                            foreach ($r in $resChunk) { [void]$outArr.Add($r) }
                            $curBatch.Clear()
                            $curChars = 0
                        }
                        [void]$curBatch.Add($uLine)
                        $curChars += $uLine.Length + 1
                    }
                    if ($curBatch.Count -gt 0) {
                        $resChunk = & $translateBatchRecursive $url ([string[]]@($curBatch))
                        foreach ($r in $resChunk) { [void]$outArr.Add($r) }
                    }
                    return [string[]]@($outArr)
                }

                $normCmp = {
                    param([string]$s)
                    return (($s.ToLowerInvariant()) -replace "[^\p{L}\p{N}]+", " ").Trim()
                }

                # Pass 1: Translate all unique lowercased lines
                $translatedUnique = [string[]]@(& $runBatchedTranslate $sourceLang ([string[]]@($uniqueLowerList)))

                # Pass 2: Any line still unchanged -> force retry with detected song language (and/or English)
                $unchangedIdxs = New-Object System.Collections.ArrayList
                for ($i = 0; $i -lt $uniqueLowerList.Count; $i++) {
                    $origLow = [string]$uniqueLowerList[$i]
                    $gotVal = if ($i -lt $translatedUnique.Count) { [string]$translatedUnique[$i] } else { "" }
                    if (-not [string]::IsNullOrWhiteSpace($origLow) -and (& $normCmp $gotVal) -eq (& $normCmp $origLow)) {
                        [void]$unchangedIdxs.Add($i)
                    }
                }
                if ($unchangedIdxs.Count -gt 0) {
                    $retryLangs = New-Object System.Collections.ArrayList
                    if ($sourceLang -eq "auto" -and -not [string]::IsNullOrWhiteSpace($detectedLangBox.lang) -and $detectedLangBox.lang -ne $targetLang) {
                        [void]$retryLangs.Add($detectedLangBox.lang)
                    }
                    if ($targetLang -ne "en" -and -not $retryLangs.Contains("en") -and $sourceLang -ne "en") {
                        [void]$retryLangs.Add("en")
                    }
                    foreach ($rl in $retryLangs) {
                        if ($unchangedIdxs.Count -eq 0) { break }
                        $retryTexts = [string[]]@($unchangedIdxs | ForEach-Object { [string]$uniqueLowerList[$_] })
                        try {
                            $retryRes = & $runBatchedTranslate $rl $retryTexts
                            $stillUnchanged = New-Object System.Collections.ArrayList
                            for ($k = 0; $k -lt $unchangedIdxs.Count; $k++) {
                                $idx = [int]$unchangedIdxs[$k]
                                $cand = if ($k -lt $retryRes.Count) { [string]$retryRes[$k] } else { "" }
                                if (-not [string]::IsNullOrWhiteSpace($cand) -and (& $normCmp $cand) -ne (& $normCmp ([string]$uniqueLowerList[$idx]))) {
                                    $translatedUnique[$idx] = $cand
                                } else {
                                    [void]$stillUnchanged.Add($idx)
                                }
                            }
                            $unchangedIdxs = $stillUnchanged
                        } catch { [void]$_ }
                    }
                }
                $wc.Dispose()

                # Reconstruct full line list in original order, restoring natural leading capitalization
                $outLines = New-Object System.Collections.ArrayList
                foreach ($line in $inputLines) {
                    $trimmed = $line.Trim()
                    if ([string]::IsNullOrWhiteSpace($trimmed)) {
                        [void]$outLines.Add("")
                    } else {
                        $low = $trimmed.ToLowerInvariant()
                        $uIdx = $uniqueMap[$low]
                        $val = if ($uIdx -lt $translatedUnique.Count) { ([string]$translatedUnique[$uIdx]).Trim() } else { $line }
                        if ($val.Length -gt 0 -and $trimmed.Length -gt 0 -and [char]::IsUpper($trimmed[0]) -and [char]::IsLower($val[0])) {
                            $val = [char]::ToUpperInvariant($val[0]) + $val.Substring(1)
                        }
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
            catch { [void]$_ }
        }
        finally {
            try { $client.Close() } catch { [void]$_ }
        }
    }
}
finally {
    Close-SyncTunnel
    $listener.Stop()
}
