<#
R-32 / DF-OWNER-04 - ACTIVATION_SEQUENCE.md step 8: BUILD the one-transaction apply file for DealFit migrations 0016 + 0022.
PREPARED, NOT RUN. It reads two files from a named commit, checks their sha256 against the reviewed bytes, and writes
"begin; <0016> <0022> commit;" to -Out. It calls no service and applies nothing; the sequence applies the file with:
  npx supabase db query --linked --project-ref qbddbblhduzwcfwslbac --file <Out>
Capture starts at that file's "commit;". Never use `supabase db push` or `supabase migration up` against production: they would
apply every unapplied file, each in its own transaction.
  powershell -File scripts\crm-r32\dealfit-crm-build-apply.ps1 -Commit <published release commit> -Out <path outside the repo>
#>
param(
  [Parameter(Mandatory = $true)][string]$Commit,
  [Parameter(Mandatory = $true)][string]$Out,
  [string]$Repo = ""
)
$ErrorActionPreference = "Stop"
if (-not $Repo) { $Repo = (Resolve-Path (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) "..\..")).Path }   # the checkout holding this script
# The reviewed bytes (LF): 0016 as shipped since dfb7a4d; 0022 as reviewed at 9f339b0, where it was 0017 - only the number and, since 2026-12-15, comments differ (also pinned by tests/_r32_pins.mjs).
$Pins = [ordered]@{
  "supabase/migrations/0016_account_verified_events.sql" = "6b31d37a919fbc004cb52331ebf1fd2fa069405acbe9a5bf5e25c18e650c66e2"
  "supabase/migrations/0022_account_deleted_events.sql"  = "85de0afa670b3da83a03e1905376b2019ac5e766e7809c9660b13e62b1e85d1d"
}
if ($Commit -notmatch '^[0-9a-f]{7,40}$') { throw "REFUSED: -Commit must be a commit id" }
if ((Resolve-Path -LiteralPath (Split-Path -Parent $Out)).Path.StartsWith($Repo, [StringComparison]::OrdinalIgnoreCase)) { throw "REFUSED: write -Out outside the repository" }
$sha = [Security.Cryptography.SHA256]::Create()
$parts = New-Object System.Collections.Generic.List[byte[]]
try {
  $i = 0
  foreach ($f in $Pins.Keys) {
    # raw blob bytes through an OS-level redirect (no PowerShell text decoding, which would alter non-ASCII characters)
    $tmp = "$Out.part$i"; $i++
    $p = Start-Process -FilePath "git" -ArgumentList @("-C", "`"$Repo`"", "-c", "core.autocrlf=false", "show", "${Commit}:$f") -RedirectStandardOutput $tmp -NoNewWindow -Wait -PassThru
    try {
      if ($p.ExitCode -ne 0) { throw "REFUSED: $f is not at $Commit" }
      $bytes = [IO.File]::ReadAllBytes($tmp)
    } finally { if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force } }
    $h = (($sha.ComputeHash($bytes) | ForEach-Object { $_.ToString("x2") }) -join "")
    if ($h -ne $Pins[$f]) { throw "REFUSED: $f at $Commit is $($h.Substring(0, 12)), not the reviewed $($Pins[$f].Substring(0, 12))" }
    $parts.Add($bytes)
    Write-Output ("ok  {0}  {1}" -f $f, $h.Substring(0, 16))
  }
} finally { $sha.Dispose() }
$ascii = [Text.Encoding]::ASCII
$all = New-Object System.Collections.Generic.List[byte]
$all.AddRange($ascii.GetBytes("begin;`n")); foreach ($b in $parts) { $all.AddRange($b) }; $all.AddRange($ascii.GetBytes("commit;`n"))
[IO.File]::WriteAllBytes($Out, $all.ToArray())
Write-Output ("wrote {0} ({1} bytes): begin; 0016; 0022; commit;  -- nothing applied" -f $Out, (Get-Item -LiteralPath $Out).Length)
