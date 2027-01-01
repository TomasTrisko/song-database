param([switch]$TestSearch)
$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$testDir=Join-Path ([IO.Path]::GetTempPath()) ('pulse-test-'+[guid]::NewGuid().ToString('N'))
[void](New-Item -ItemType Directory (Join-Path $testDir 'data/test') -Force)
Get-ChildItem -LiteralPath $root -File | Copy-Item -Destination $testDir
$server=Join-Path $testDir 'server.ps1'
[IO.File]::WriteAllText($server,[IO.File]::ReadAllText($server).Replace('[System.Net.IPAddress]::Any','[System.Net.IPAddress]::Loopback').Replace('$client = $listener.AcceptTcpClient()', 'if (Test-Path (Join-Path $RootDir stop.test)) { break }; if (!$listener.Pending()) { Start-Sleep -Milliseconds 25; continue }; $client = $listener.AcceptTcpClient()'),[Text.Encoding]::UTF8)
[IO.File]::WriteAllText((Join-Path $testDir 'data/songs.json'),'[{"id":"test","title":"Sample","audioFile":"/data/test/a.mp3"}]')
[IO.File]::WriteAllText((Join-Path $testDir 'data/test/a.mp3'),'fixture')
$port=Get-Random -Minimum 30000 -Maximum 48000
$base="http://127.0.0.1:$port"
$worker=[PowerShell]::Create()
[void]$worker.AddCommand($server).AddParameter('Port',$port).AddParameter('NoBrowser',$true)
$handle=$worker.BeginInvoke()
try {
 Start-Sleep -Seconds 3
 $js=Invoke-RestMethod "$base/script.js" -TimeoutSec 6
 if($js -notmatch 'pulseDoctor'){throw 'Bundle'}
 if((Invoke-RestMethod "$base/pulse.css") -notmatch 'pulse-panel'){throw 'CSS'}
 if($js -notmatch 'pulseWrapped'){throw 'Wrapped'}
 if((Invoke-RestMethod "$base/api/songs")[0].id -ne 'test'){throw 'Unexpected server'}
 $versionUrl="$base/api/songs/test"
 $original=Invoke-RestMethod $versionUrl -Method Put -ContentType 'application/json' -Body '{"lyrics":"[00:02]A\n[00:08]B"}'
 foreach($lang in 'uk','cs'){
   $payload=@{lyricVersion=@{id=$lang;label=$lang;text="X`nY"}} | ConvertTo-Json
   $saved=Invoke-RestMethod $versionUrl -Method Put -ContentType 'application/json' -Body $payload
   if ($saved.lyricVersions -isnot [array] -or $saved.lyrics -ne $original.lyrics) {throw 'Lyric version save'}
 }
 $disk=Get-Content (Join-Path $testDir 'data/songs.json') -Raw | ConvertFrom-Json
 if ($disk.lyricVersions.Count -ne 2) {throw 'Lyric versions on disk'}
 foreach($lang in 'uk','cs'){
   $payload=@{lyricVersion=@{id=$lang;remove=$true}} | ConvertTo-Json
   $saved=Invoke-RestMethod $versionUrl -Method Put -ContentType 'application/json' -Body $payload
 }
 if (@($saved.lyricVersions | Where-Object { !$_.deleted }).Count -ne 0 -or $saved.lyrics -ne $original.lyrics) {throw 'Lyric version delete'}
 'PASS: Lyric versions'
 $syncBase="$base/api/sync/v2"
 $payload='{"songUpdates":[{"id":"test","lyricVersions":[{"id":"uk","text":"old","label":"uk","updatedAt":1},{"id":"phone","label":"mobile","text":"[00:02]Test","updatedAt":10}]}]}'
 $null=Invoke-RestMethod "$syncBase/commit-meta" -Method Post -Body $payload -ContentType 'application/json'
 $song=(Invoke-RestMethod "$syncBase/manifest").songs[0]
 $live=@($song.lyricVersions | Where-Object { !$_.deleted })
 if ($live.Count -ne 1 -or $live[0].id -ne 'phone' -or $song.lyrics -ne $original.lyrics) {throw 'Sync tombstone or upload'}
 $null=Invoke-RestMethod $versionUrl -Method Put -ContentType 'application/json' -Body '{"lyricVersion":{"id":"desk","label":"PC","text":"new"}}'
 $payload='{"songUpdates":[{"id":"test","lyricVersions":[{"id":"phone","label":"mobile","text":"edited","updatedAt":20},{"id":"desk","label":"PC","text":"older","updatedAt":1}]}]}'
 $null=Invoke-RestMethod "$syncBase/commit-meta" -Method Post -Body $payload -ContentType 'application/json'
 $song=(Invoke-RestMethod "$syncBase/manifest").songs[0]
 $live=@($song.lyricVersions | Where-Object { !$_.deleted })
 if ($live.Count -ne 2 -or 'edited' -notin $live.text -or 'new' -notin $live.text) {throw 'Sync conflict'}
 'PASS: Lyric version sync manifest, update, conflict and deletion'
 if ($TestSearch) {
   foreach ($limit in 1,8) {
     $payload = @{ query='NASA moon'; limit=$limit } | ConvertTo-Json
     $search = Invoke-RestMethod "$base/api/yt-search" -Method Post -Body $payload -ContentType 'application/json' -TimeoutSec 35
     if ($search.results -isnot [array] -or $search.results.Count -ne $limit -or !$search.results[0].title) { throw 'Search results' }
     "PASS: YouTube search ($limit)"
   }
 }
 $null=Invoke-RestMethod "$base/api/stats" -Method Put -Body '{"test":{"playCount":5}}' -ContentType 'application/json'
 if((Invoke-RestMethod "$base/api/stats").test.playCount -ne 5){throw 'Stats'}
 $null=Invoke-RestMethod "$base/api/sync/v2/snapshot" -Method Post
 $null=Invoke-RestMethod "$base/api/songs/test" -Method Delete
 if((Invoke-RestMethod "$base/api/trash")[0].id -ne 'test'){throw 'Trash'}
 $null=Invoke-RestMethod "$base/api/storage-cleanup" -Method Post
 $null=Invoke-RestMethod "$base/api/restore/test" -Method Post
 if((Invoke-RestMethod "$base/api/songs")[0].id -ne 'test'){throw 'Restore'}
 if([IO.File]::ReadAllText((Join-Path $testDir 'data/test/a.mp3')) -ne 'fixture'){throw 'File'}
 if(!(Test-Path "$testDir/data/_backups/*/stats.json")){throw 'Backup'}
 $null=Invoke-RestMethod "$base/api/songs/test" -Method Put -ContentType 'application/json' -Body '{"artist":"Tester","album":"Demo"}'
 $saved=(Invoke-RestMethod "$base/api/songs")[0]
 if($saved.artist -ne 'Tester' -or $saved.album -ne 'Demo' -or $saved.title -ne 'Sample'){throw 'Metadata'}
 'PASS: Metadata'
 $sync=Invoke-RestMethod "$base/api/sync/toggle" -Method Post -Body '{"enabled":true}' -ContentType 'application/json'
 $player=@{'X-Pulse-Player'='1'}
 $null=Invoke-RestMethod "$base/api/connect/player" -Headers $player -Method Post -Body '{"enabled":true,"title":"Test"}' -ContentType 'application/json'
 $status=Invoke-RestMethod "$base/api/sync/connect" -Method Post -Headers @{'X-Sync-Pin'=$sync.pin} -Body '{"action":"next","token":"one"}' -ContentType 'application/json'
 if($status.title -ne 'Test'){throw 'Remote state'}
 $result=Invoke-RestMethod "$base/api/connect/player" -Headers $player -Method Post -Body '{"enabled":true}' -ContentType 'application/json'
 if($result.command.action -ne 'next'){throw 'Missing command'}
 $result=Invoke-RestMethod "$base/api/connect/player" -Headers $player -Method Post -Body '{"enabled":true}' -ContentType 'application/json'
 if($result.command){throw 'Duplicate command'}
 'PASS: Connect'
 $payload='{"id":"mobile_new","title":"New","lyricVersions":[{"id":"v1","label":"custom","text":"Hello","updatedAt":15}]}'
 $newSong=Invoke-RestMethod "$syncBase/upload-song" -Method Post -Body $payload -ContentType 'application/json'
 if ($newSong.lyricVersions[0].text -ne 'Hello') {throw 'Upload song lyrics'}
 'PASS: JS, CSS, stats, snapshot, trash, cleanup, restore, new song lyrics'
} finally {
 New-Item -ItemType File -Path (Join-Path $testDir 'stop.test') | Out-Null
 if(!$handle.AsyncWaitHandle.WaitOne(4000)){ $worker.Stop() }
 $null=$worker.EndInvoke($handle)
 $worker.Dispose()
}
