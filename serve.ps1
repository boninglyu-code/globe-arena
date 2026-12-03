# GLOBE ARENA - tiny local static server (no dependencies, no admin rights needed)
# Serves this folder on http://127.0.0.1:<port>/ so the page can use live ESPN data
# (browsers block cross-origin fetch from file:// pages, hence this server).

param([int]$StartPort = 8765, [switch]$NoBrowser)

$ErrorActionPreference = "Stop"
$root = [IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))
$rootWithSep = $root.TrimEnd('\') + '\'

$mime = @{
  ".html" = "text/html; charset=utf-8"
  ".htm"  = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".svg"  = "image/svg+xml"
  ".ico"  = "image/x-icon"
  ".woff2" = "font/woff2"
  ".map"  = "application/json; charset=utf-8"
  ".md"   = "text/markdown; charset=utf-8"
}

function Write-Response($stream, [int]$code, [string]$text, [byte[]]$body, [string]$ctype) {
  $reason = "OK"
  if ($code -eq 404) { $reason = "Not Found" }
  if ($code -eq 400) { $reason = "Bad Request" }
  if ($code -eq 403) { $reason = "Forbidden" }
  if ($code -eq 500) { $reason = "Internal Server Error" }
  if ($code -eq 502) { $reason = "Bad Gateway" }
  $head = "HTTP/1.1 $code $reason`r`n" +
          "Content-Type: $ctype`r`n" +
          "Content-Length: $($body.Length)`r`n" +
          "Cache-Control: no-store`r`n" +
          "Access-Control-Allow-Origin: *`r`n" +
          "Connection: close`r`n`r`n"
  $hb = [Text.Encoding]::ASCII.GetBytes($head)
  $stream.Write($hb, 0, $hb.Length)
  if ($body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
  $stream.Flush()
}

# ---------------------------------------------------------------- relay proxy
# The page cannot fetch most public sports sites directly (CORS / UA / hotlink
# rules), so the browser asks this local server to fetch them instead:
#   /proxy?url=<urlencoded absolute http(s) url>[&ttl=seconds]
# Only public hosts are allowed: loopback and private ranges are rejected.
$script:proxyCache = @{}
$script:proxyLock = New-Object object
$proxyUA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

function Test-PublicHost([string]$hostName) {
  if ([string]::IsNullOrWhiteSpace($hostName)) { return $false }
  if ($hostName -match '^(localhost|.*\.local|.*\.internal)$') { return $false }
  $addr = $null
  try {
    $addrs = [System.Net.Dns]::GetHostAddresses($hostName)
    if ($addrs.Count -eq 0) { return $false }
    $addr = $addrs[0]
  } catch { return $false }
  if ($addr.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork) {
    $b = $addr.GetAddressBytes()
    if ($b[0] -eq 10) { return $false }
    if ($b[0] -eq 127) { return $false }
    if ($b[0] -eq 169 -and $b[1] -eq 254) { return $false }
    if ($b[0] -eq 172 -and $b[1] -ge 16 -and $b[1] -le 31) { return $false }
    if ($b[0] -eq 192 -and $b[1] -eq 168) { return $false }
    if ($b[0] -eq 100 -and $b[1] -ge 64 -and $b[1] -le 127) { return $false }
  } else {
    if ($addr.IsIPv6LinkLocal -or $addr.IsIPv6SiteLocal -or $addr.IsIPv6Loopback) { return $false }
  }
  return $true
}

function Invoke-Proxy($stream, [string]$rawUrl, [int]$ttl, [string]$referer, [string]$mode) {
  $target = $null
  if (-not [Uri]::TryCreate($rawUrl, [UriKind]::Absolute, [ref]$target)) {
    $b = [Text.Encoding]::UTF8.GetBytes('{"error":"bad url"}')
    Write-Response $stream 400 "bad" $b "application/json; charset=utf-8"; return
  }
  if ($target.Scheme -ne "http" -and $target.Scheme -ne "https") {
    $b = [Text.Encoding]::UTF8.GetBytes('{"error":"scheme not allowed"}')
    Write-Response $stream 400 "bad" $b "application/json; charset=utf-8"; return
  }
  if (-not (Test-PublicHost $target.Host)) {
    $b = [Text.Encoding]::UTF8.GetBytes('{"error":"host not allowed"}')
    Write-Response $stream 403 "denied" $b "application/json; charset=utf-8"; return
  }

  $key = $target.AbsoluteUri + "|" + $referer + "|" + $mode
  $now = [DateTime]::UtcNow
  $hit = $null
  [System.Threading.Monitor]::Enter($script:proxyLock)
  try {
    if ($script:proxyCache.ContainsKey($key)) {
      $entry = $script:proxyCache[$key]
      if (($now - $entry.at).TotalSeconds -lt $ttl) { $hit = $entry }
    }
  } finally { [System.Threading.Monitor]::Exit($script:proxyLock) }

  if ($null -ne $hit) {
    Write-Host ("  proxy  HIT  {0}" -f $key) -ForegroundColor DarkGray
    Write-Response $stream 200 "ok" $hit.body $hit.ctype
    return
  }

  $resp = $null
  $lastErr = ""
  for ($try = 0; $try -lt 2; $try++) {
    try {
      $req = [System.Net.HttpWebRequest]::Create($target)
      $req.UserAgent = $proxyUA
      $req.Accept = "*/*"
      $req.Timeout = 15000
      $req.ReadWriteTimeout = 20000
      $req.AutomaticDecompression = [System.Net.DecompressionMethods]::GZip -bor [System.Net.DecompressionMethods]::Deflate
      if ($mode -eq "fs") {
        $req.Referer = "https://www.flashscore.com/"
        $req.Headers.Add("x-fsign", "SW9D1eZo")
      } elseif ([string]::IsNullOrEmpty($referer)) { $req.Referer = ("{0}://{1}/" -f $target.Scheme, $target.Host) } else { $req.Referer = $referer }
      $resp = $req.GetResponse()
      break
    } catch {
      $lastErr = $_.Exception.Message
      if ($_.Exception.InnerException) { $lastErr = $_.Exception.InnerException.Message }
      Start-Sleep -Milliseconds 250
    }
  }
  if ($null -eq $resp) {
    Write-Host ("  proxy  FAIL {0} :: {1}" -f $key, $lastErr) -ForegroundColor DarkYellow
    $msg = '{"error":"upstream failed","detail":"' + ($lastErr -replace '"',"'") + '"}'
    $b = [Text.Encoding]::UTF8.GetBytes($msg)
    Write-Response $stream 502 "upstream" $b "application/json; charset=utf-8"; return
  }

  try {
    $ms = New-Object System.IO.MemoryStream
    $rs = $resp.GetResponseStream()
    $buf = New-Object byte[] 16384
    $total = 0
    while (($n = $rs.Read($buf, 0, $buf.Length)) -gt 0) {
      $total += $n
      if ($total -gt 6MB) { break }
      $ms.Write($buf, 0, $n)
    }
    $rs.Close()
    $bytes = $ms.ToArray()
    $ctype = $resp.ContentType

    # --- slim: WTT 的 GetOfficialResult 单次 6MB，这里投影成 <200KB 的精简结构 ---
    if ($mode -eq "wttslim" -and $target.AbsoluteUri -match "GetOfficialResult") {
      try {
        $raw = [Text.Encoding]::UTF8.GetString($bytes)
        $arr = $raw | ConvertFrom-Json
        $slim = foreach ($it in $arr) {
          $mc = $it.match_card
          if (-not $mc) { continue }
          $cs = $mc.competitiors
          if (-not $cs -or $cs.Count -lt 2) { continue }
          $h = $cs[0]; $a = $cs[1]
          [ordered]@{
            d = $it.documentCode
            s = $it.startDateLocal
            h = [ordered]@{ n = $h.competitiorName; o = $h.competitiorOrg; t = $h.competitorType }
            a = [ordered]@{ n = $a.competitiorName; o = $a.competitiorOrg; t = $a.competitorType }
            sm = $mc.teamMatchScoresSummary
            bd = $mc.teamMatchScores
            tb = $mc.tableName
            se = $mc.subEventDescription
            rs = $mc.resultStatus
          }
        }
        $bytes = [Text.Encoding]::UTF8.GetBytes(($slim | ConvertTo-Json -Depth 6 -Compress))
        $ctype = "application/json; charset=utf-8"
        Write-Host ("  proxy  SLIM {0} -> {1}b" -f $target.AbsoluteUri.Substring(0,60), $bytes.Length) -ForegroundColor DarkCyan
      } catch {
        Write-Host "  proxy  SLIM failed, fallback to raw" -ForegroundColor DarkYellow
      }
    }
    if ([string]::IsNullOrEmpty($ctype)) { $ctype = "application/octet-stream" }
    $status = [int]$resp.StatusCode
    $resp.Close()

    [System.Threading.Monitor]::Enter($script:proxyLock)
    try {
      if ($script:proxyCache.Count -gt 240) { $script:proxyCache.Clear() }
      $script:proxyCache[$key] = @{ at = $now; body = $bytes; ctype = $ctype }
    } finally { [System.Threading.Monitor]::Exit($script:proxyLock) }

    Write-Host ("  proxy  GET  {0}  {1}b  {2}" -f $status, $bytes.Length, $key) -ForegroundColor DarkGray
    if ($status -ge 400) { Write-Response $stream 502 "upstream" $bytes "application/json; charset=utf-8" }
    else { Write-Response $stream 200 "ok" $bytes $ctype }
  } catch {
    try { $resp.Close() } catch { }
    $b = [Text.Encoding]::UTF8.GetBytes('{"error":"read failed"}')
    Write-Response $stream 502 "read" $b "application/json; charset=utf-8"
  }
}

$listener = $null
$port = $StartPort
for ($i = 0; $i -lt 12; $i++) {
  try {
    $candidate = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $port)
    $candidate.Start()
    $listener = $candidate
    break
  } catch {
    $port++
  }
}
if ($null -eq $listener) {
  Write-Host "Could not bind a local port. Close other servers and retry." -ForegroundColor Red
  exit 1
}

$url = "http://127.0.0.1:$port/index.html"
Write-Host ""
Write-Host "  GLOBE ARENA  -  local server" -ForegroundColor Cyan
Write-Host "  root : $root"
Write-Host "  url  : $url"
Write-Host "  stop : press Ctrl+C or close this window"
Write-Host ""

if (-not $NoBrowser) {
  try { Start-Process $url } catch { Write-Host "Open $url manually." -ForegroundColor Yellow }
}

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 5000
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream, [Text.Encoding]::ASCII, $false, 2048, $true)
      $requestLine = $reader.ReadLine()
      if ([string]::IsNullOrWhiteSpace($requestLine)) { $client.Close(); continue }
      $parts = $requestLine.Split(' ')
      $method = $parts[0]
      $rawPath = "/"
      if ($parts.Length -ge 2) { $rawPath = $parts[1] }

      # drain headers
      while ($true) {
        $h = $reader.ReadLine()
        if ($null -eq $h -or $h -eq "") { break }
      }

      $pathOnly = $rawPath.Split('?')[0]
      $queryOnly = ""
      if ($rawPath.Contains('?')) { $queryOnly = $rawPath.Substring($rawPath.IndexOf('?') + 1) }
      try { $pathOnly = [Uri]::UnescapeDataString($pathOnly) } catch { }

      if ($pathOnly -eq "/proxy") {
        $targetUrl = ""
        $ttlSec = 90
        $refUrl = ""
        $fsMode = ""
        foreach ($pair in $queryOnly.Split('&')) {
          if ($pair -match '^url=(.*)$') { try { $targetUrl = [Uri]::UnescapeDataString($matches[1]) } catch { } }
          elseif ($pair -match '^ttl=(\d+)$') { $ttlSec = [int]$matches[1] }
          elseif ($pair -match '^ref=(.*)$') { try { $refUrl = [Uri]::UnescapeDataString($matches[1]) } catch { } }
          elseif ($pair -match '^fs=1$') { $fsMode = "fs" }
          elseif ($pair -match '^slim=wtt$') { $fsMode = "wttslim" }
        }
        Invoke-Proxy $stream $targetUrl $ttlSec $refUrl $fsMode
        $client.Close()
        continue
      }

      $rel = $pathOnly.TrimStart('/')
      if ([string]::IsNullOrEmpty($rel)) { $rel = "index.html" }
      $full = [IO.Path]::GetFullPath((Join-Path $root $rel))

      if (-not $full.StartsWith($rootWithSep, [StringComparison]::OrdinalIgnoreCase)) {
        $b = [Text.Encoding]::UTF8.GetBytes("400 Bad Request")
        Write-Response $stream 400 "bad" $b "text/plain; charset=utf-8"
      } elseif (-not (Test-Path -LiteralPath $full -PathType Leaf)) {
        $b = [Text.Encoding]::UTF8.GetBytes("404 Not Found: $rel")
        Write-Response $stream 404 "missing" $b "text/plain; charset=utf-8"
      } else {
        $ext = [IO.Path]::GetExtension($full).ToLowerInvariant()
        $ctype = $mime[$ext]
        if ([string]::IsNullOrEmpty($ctype)) { $ctype = "application/octet-stream" }
        $bytes = [IO.File]::ReadAllBytes($full)
        if ($method -eq "HEAD") {
          $head = "HTTP/1.1 200 OK`r`nContent-Type: $ctype`r`nContent-Length: $($bytes.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
          $hb = [Text.Encoding]::ASCII.GetBytes($head)
          $stream.Write($hb, 0, $hb.Length)
          $stream.Flush()
        } else {
          Write-Response $stream 200 "ok" $bytes $ctype
        }
      }
    } catch {
      # a broken request should never kill the server
    } finally {
      try { $client.Close() } catch { }
    }
  }
} finally {
  $listener.Stop()
}
