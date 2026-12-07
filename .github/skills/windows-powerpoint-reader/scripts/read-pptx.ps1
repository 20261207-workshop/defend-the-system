[CmdletBinding()]
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [string]$Source,

  [Parameter(Mandatory = $false)]
  [string]$OutFile
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $utf8NoBom

function Release-ComObject {
  param([object]$ComObject)
  if ($null -ne $ComObject -and [System.Runtime.InteropServices.Marshal]::IsComObject($ComObject)) {
    try {
      [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($ComObject)
    } catch {
      # Ignore RCW teardown errors during cleanup.
    }
  }
}

function Get-ComIdentity {
  param([Parameter(Mandatory = $true)][object]$ComObject)
  $ptr = [System.Runtime.InteropServices.Marshal]::GetIUnknownForObject($ComObject)
  try {
    return $ptr.ToInt64()
  } finally {
    [void][System.Runtime.InteropServices.Marshal]::Release($ptr)
  }
}

function Normalize-Text {
  param([string]$Text)
  if ($null -eq $Text) { return '' }
  $normalized = $Text -replace "`r`n", "`n"
  $normalized = $normalized -replace "`r", "`n"
  $normalized = $normalized -replace [string][char]11, "`n"
  return $normalized.TrimEnd("`n")
}

function Decode-NonAsciiUtf8Percent {
  param([Parameter(Mandatory = $true)][string]$PathText)
  return [regex]::Replace($PathText, '(?:%[89A-Fa-f][0-9A-Fa-f])+', {
    param($match)
    $hexParts = $match.Value.Substring(1) -split '%'
    $bytes = New-Object byte[] $hexParts.Length
    for ($i = 0; $i -lt $hexParts.Length; $i++) {
      $bytes[$i] = [Convert]::ToByte($hexParts[$i], 16)
    }
    return [System.Text.Encoding]::UTF8.GetString($bytes)
  })
}

function Resolve-PptxTarget {
  param([Parameter(Mandatory = $true)][string]$InputSource)

  $trimmed = $InputSource.Trim()
  if ([string]::IsNullOrWhiteSpace($trimmed)) {
    throw 'Source path or URL is empty.'
  }

  if ($trimmed -notmatch '^(?i)https?://') {
    $fullPath = [System.IO.Path]::GetFullPath($trimmed)
    if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
      throw "Local file not found: $fullPath"
    }
    if ($fullPath.Length -gt 255) {
      throw "Resolved local path exceeds 255 characters ($($fullPath.Length)); PowerPoint COM rejects longer paths (0x80048240)."
    }
    return [pscustomobject]@{
      Target  = $fullPath
      IsLocal = $true
    }
  }

  $withoutHash = ($trimmed -split '#', 2)[0]
  $parts = $withoutHash -split '\?', 2
  $basePart = $parts[0]
  $rawQuery = if ($parts.Count -gt 1) { $parts[1] } else { '' }

  [System.Uri]$uri = $null
  if (-not [System.Uri]::TryCreate($basePart, [System.UriKind]::Absolute, [ref]$uri)) {
    throw "Invalid URL: $trimmed"
  }
  if ($uri.Scheme -ne 'http' -and $uri.Scheme -ne 'https') {
    throw "Unsupported URL scheme: $($uri.Scheme)"
  }

  $authority = $uri.GetLeftPart([System.UriPartial]::Authority)
  if (-not $basePart.StartsWith($authority, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Could not separate authority from URL: $trimmed"
  }
  $rawPath = $basePart.Substring($authority.Length)

  $target = $null
  if ($rawPath -match '(?i)/_layouts/15/Doc\.aspx$') {
    $sourcedocParams = @()
    foreach ($token in ($rawQuery -split '&')) {
      if ($token -match '(?i)^sourcedoc=(.+)$') {
        $sourcedocParams += $token
      }
    }
    if ($sourcedocParams.Count -ne 1) {
      throw "Doc.aspx URL must contain exactly one sourcedoc query parameter (found $($sourcedocParams.Count))."
    }
    $normalizedPath = if ($rawPath -match '(?i)^/:p:/r(?:/|$)') {
      $rawPath
    } else {
      '/:p:/r' + $rawPath
    }
    $target = "${authority}${normalizedPath}?$($sourcedocParams[0])"
  } elseif ($rawPath -match '(?i)/:p:/') {
    $target = "$authority$rawPath"
  } elseif ($rawPath -match '(?i)\.(pptx|ppt|ppsx|potx|pptm|potm|ppsm)$') {
    $target = "$authority$rawPath"
    if ($target.Length -gt 255) {
      $decodedPath = Decode-NonAsciiUtf8Percent -PathText $rawPath
      $target = "$authority$decodedPath"
    }
  } else {
    throw "Unsupported PowerPoint URL format: $trimmed"
  }

  if ($target.Length -gt 255) {
    throw "Normalized URL exceeds 255 characters ($($target.Length)); PowerPoint COM rejects longer URLs (0x80048240)."
  }

  return [pscustomobject]@{
    Target  = $target
    IsLocal = $false
  }
}

function Extract-ShapeEntries {
  param(
    [Parameter(Mandatory = $true)][object]$Shape,
    [Parameter(Mandatory = $true)][AllowEmptyCollection()][System.Collections.Generic.List[object]]$Entries,
    [Parameter(Mandatory = $true)][hashtable]$Stats
  )

  $Stats.VisitedShapes++
  $shapeType = [int]$Shape.Type
  $shapeName = [string]$Shape.Name

  if ($shapeType -eq 6) {
    $groupItems = $null
    try {
      $groupItems = $Shape.GroupItems
      $count = [int]$groupItems.Count
      for ($i = 1; $i -le $count; $i++) {
        $child = $null
        try {
          $child = $groupItems.Item($i)
          Extract-ShapeEntries -Shape $child -Entries $Entries -Stats $Stats
        } finally {
          Release-ComObject $child
        }
      }
    } finally {
      Release-ComObject $groupItems
    }
    return
  }

  if ([int]$Shape.HasTable -eq -1) {
    $table = $null
    $rowsObj = $null
    $colsObj = $null
    try {
      $table = $Shape.Table
      $rowsObj = $table.Rows
      $colsObj = $table.Columns
      $rowCount = [int]$rowsObj.Count
      $colCount = [int]$colsObj.Count
      $rows = New-Object System.Collections.Generic.List[object]

      for ($r = 1; $r -le $rowCount; $r++) {
        $rowValues = New-Object System.Collections.Generic.List[string]
        for ($c = 1; $c -le $colCount; $c++) {
          $cell = $null
          $cellShape = $null
          $tf = $null
          $tr = $null
          try {
            $cell = $table.Cell($r, $c)
            $cellShape = $cell.Shape
            $cellText = ''
            if ([int]$cellShape.HasTextFrame -eq -1) {
              $tf = $cellShape.TextFrame
              if ([int]$tf.HasText -eq -1) {
                $tr = $tf.TextRange
                $cellText = Normalize-Text -Text ([string]$tr.Text)
              }
            }
            $rowValues.Add($cellText)
          } finally {
            Release-ComObject $tr
            Release-ComObject $tf
            Release-ComObject $cellShape
            Release-ComObject $cell
          }
        }
        $rows.Add($rowValues.ToArray())
      }

      $Entries.Add([ordered]@{
        name = $shapeName
        kind = 'table'
        rows = $rows.ToArray()
      })
    } finally {
      Release-ComObject $colsObj
      Release-ComObject $rowsObj
      Release-ComObject $table
    }
    return
  }

  if ([int]$Shape.HasTextFrame -eq -1) {
    $tf = $null
    $tr = $null
    try {
      $tf = $Shape.TextFrame
      if ([int]$tf.HasText -eq -1) {
        $tr = $tf.TextRange
        $text = Normalize-Text -Text ([string]$tr.Text)
        if ($text.Length -gt 0) {
          $Entries.Add([ordered]@{
            name = $shapeName
            kind = 'text'
            text = $text
          })
        }
      }
    } finally {
      Release-ComObject $tr
      Release-ComObject $tf
    }
  }
}

$resolved = Resolve-PptxTarget -InputSource $Source

$app = $null
$presentations = $null
$existingComObjects = New-Object 'System.Collections.Generic.List[object]'
$pres = $null
$slides = $null
$shouldClose = $false

try {
  $app = New-Object -ComObject PowerPoint.Application
  $presentations = $app.Presentations

  # Keep existing presentation RCWs alive until after Open() and identity comparison;
  # releasing them early lets COM reuse the same proxy address for a newly opened deck.
  $existingIds = New-Object 'System.Collections.Generic.HashSet[long]'
  $existingCount = [int]$presentations.Count
  for ($i = 1; $i -le $existingCount; $i++) {
    $existing = $presentations.Item($i)
    $existingComObjects.Add($existing)
    [void]$existingIds.Add((Get-ComIdentity -ComObject $existing))
  }

  # ReadOnly = -1 (msoTrue), Untitled = 0 (msoFalse), WithWindow = -1 (msoTrue).
  $pres = $presentations.Open($resolved.Target, -1, 0, -1)
  if ($null -eq $pres) {
    throw "PowerPoint did not return a presentation for: $($resolved.Target)"
  }

  $presId = Get-ComIdentity -ComObject $pres
  if ($existingIds.Contains($presId)) {
    throw "Target matched an already-open presentation; refusing to read or close an existing window."
  }

  $readOnly = [int]$pres.ReadOnly
  if ($readOnly -ne -1) {
    throw "Opened presentation is not read-only (ReadOnly=$readOnly); refusing to read or close it."
  }

  $fullName = [string]$pres.FullName
  if ($resolved.IsLocal) {
    $openedFull = [System.IO.Path]::GetFullPath($fullName)
    if (-not [System.String]::Equals($openedFull, $resolved.Target, [System.StringComparison]::OrdinalIgnoreCase)) {
      throw "Opened local presentation ($openedFull) does not match requested file ($($resolved.Target))."
    }
  }

  # Safe to close only after confirming this presentation is newly opened and read-only.
  $shouldClose = $true

  $slides = $pres.Slides
  $slideCount = [int]$slides.Count
  $slideList = New-Object System.Collections.Generic.List[object]
  $totalShapes = 0
  $totalItems = 0

  for ($s = 1; $s -le $slideCount; $s++) {
    $slide = $null
    $shapes = $null
    try {
      $slide = $slides.Item($s)
      $shapes = $slide.Shapes
      $shapeCount = [int]$shapes.Count
      $entries = New-Object 'System.Collections.Generic.List[object]'
      $stats = @{ VisitedShapes = 0 }

      for ($j = 1; $j -le $shapeCount; $j++) {
        $shape = $null
        try {
          $shape = $shapes.Item($j)
          Extract-ShapeEntries -Shape $shape -Entries $entries -Stats $stats
        } finally {
          Release-ComObject $shape
        }
      }

      $totalShapes += $stats.VisitedShapes
      $totalItems += $entries.Count
      $slideList.Add([ordered]@{
        index      = $s
        shapeCount = $stats.VisitedShapes
        items      = $entries.ToArray()
      })
    } finally {
      Release-ComObject $shapes
      Release-ComObject $slide
    }
  }

  $payload = [ordered]@{
    source     = $Source
    target     = $resolved.Target
    name       = [string]$pres.Name
    fullName   = $fullName
    readOnly   = $readOnly
    slideCount = $slideCount
    shapeCount = $totalShapes
    itemCount  = $totalItems
    slides     = $slideList.ToArray()
  }

  $json = $payload | ConvertTo-Json -Depth 10
  if (-not [string]::IsNullOrWhiteSpace($OutFile)) {
    $outFullPath = [System.IO.Path]::GetFullPath($OutFile)
    $outDir = [System.IO.Path]::GetDirectoryName($outFullPath)
    if ($outDir -and -not (Test-Path -LiteralPath $outDir)) {
      New-Item -ItemType Directory -Force -Path $outDir | Out-Null
    }
    [System.IO.File]::WriteAllText($outFullPath, $json, $utf8NoBom)
    Write-Output ([ordered]@{
      outFile    = $outFullPath
      readOnly   = $readOnly
      slideCount = $slideCount
      shapeCount = $totalShapes
      itemCount  = $totalItems
    } | ConvertTo-Json -Compress)
  } else {
    Write-Output $json
  }
} finally {
  Release-ComObject $slides
  if ($shouldClose -and $null -ne $pres) {
    try {
      $pres.Close()
    } catch {
      # Preserve the primary error if closing fails.
    }
  }
  Release-ComObject $pres
  foreach ($existingObj in $existingComObjects) {
    Release-ComObject $existingObj
  }
  Release-ComObject $presentations
  Release-ComObject $app
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
