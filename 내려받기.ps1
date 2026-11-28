# 발걸음 이야기 — 서버의 기록·목소리·사진을 이 컴퓨터 「여행자료」 폴더로 (보관용)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$base = "https://walk.presencewalk.com"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$out = Join-Path $here "여행자료\내려받은것"
New-Item -ItemType Directory -Force -Path (Join-Path $out "녹음"), (Join-Path $out "사진") | Out-Null
$sec = Read-Host "여행 번호 8자리를 넣고 Enter (글자가 보이지 않아도 정상)" -AsSecureString
$code = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
$h = @{ "x-code" = $code }
try { $j = Invoke-RestMethod -Uri "$base/api/entries" -Headers $h } catch { Write-Host "[!] 여행 번호가 맞지 않거나 인터넷이 안 됩니다."; exit 1 }
$stamp = Get-Date -Format "yyyy-MM-dd_HHmm"
($j | ConvertTo-Json -Depth 8) | Out-File -Encoding utf8 (Join-Path $out "기록_$stamp.json")
$na = 0; $np = 0
foreach ($e in $j.entries) {
  $name = "$($e.localDay)_$($e.localTime -replace ':','')_$($e.id)"
  if ($e.hasAudio) {
    $f = Join-Path $out "녹음\$name.webm"
    if (-not (Test-Path $f)) { Invoke-WebRequest -Uri "$base/api/audio/$($e.id)" -Headers $h -OutFile $f; $na++ }
  }
  foreach ($p in $e.photos) {
    $f = Join-Path $out "사진\$($name)_$($p.pid).jpg"
    if (-not (Test-Path $f)) { Invoke-WebRequest -Uri "$base/api/photo/$($e.id)/$($p.pid)" -Headers $h -OutFile $f; $np++ }
  }
}
Write-Host ""
Write-Host "완료! 기록 $($j.entries.Count)개, 새 녹음 $na개, 새 사진 $np장을 받았습니다."
Write-Host "폴더: $out"
