param(
    [Parameter(Mandatory = $true)]
    [string]$JdkPath,
    [string]$OutputDirectory = ""
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    $OutputDirectory = Join-Path $PSScriptRoot "..\exports"
}

$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot ".."))
$outputRoot = [System.IO.Path]::GetFullPath($OutputDirectory)
$stagingRoot = Join-Path $outputRoot ".axoli-export-staging"
$appRoot = Join-Path $stagingRoot "Axoli Creator"
$appVersion = (Get-Content -Raw -LiteralPath (Join-Path $projectRoot "src-tauri\tauri.conf.json") | ConvertFrom-Json).version
$zipPath = Join-Path $outputRoot "Axoli Creator $appVersion Windows x64.zip"
$jdkRoot = [System.IO.Path]::GetFullPath($JdkPath)

function Assert-PathInsideOutput([string]$Path) {
    $fullPath = [System.IO.Path]::GetFullPath($Path)
    $prefix = $outputRoot.TrimEnd('\') + '\'
    if (-not $fullPath.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to modify a path outside the export directory: $fullPath"
    }
}

function Get-JavaVersionOutput([string]$Executable) {
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $Executable
    $startInfo.Arguments = "-version"
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $process = [System.Diagnostics.Process]::Start($startInfo)
    $stdout = $process.StandardOutput.ReadToEnd()
    $stderr = $process.StandardError.ReadToEnd()
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) {
        throw "Java version check failed with exit code $($process.ExitCode)."
    }
    return "$stdout`n$stderr"
}

$sourceExe = Join-Path $projectRoot "Axoli Creator.exe"
$sourceReadme = Join-Path $projectRoot "app\README.txt"
$sourceIcon = Join-Path $projectRoot "app\icon.ico"
$sourceNotices = Join-Path $projectRoot "app\THIRD-PARTY-NOTICES.txt"
$blocklyLicense = Join-Path $projectRoot "vendor\blockly\LICENSE.txt"
$javaExe = Join-Path $jdkRoot "bin\java.exe"
$javacExe = Join-Path $jdkRoot "bin\javac.exe"

foreach ($requiredPath in @($sourceExe, $sourceReadme, $sourceIcon, $sourceNotices, $blocklyLicense, $javaExe, $javacExe)) {
    if (-not (Test-Path -LiteralPath $requiredPath)) {
        throw "Required export file is missing: $requiredPath"
    }
}

$javaVersionOutput = Get-JavaVersionOutput $javaExe
if ($javaVersionOutput -notmatch 'version "21(?:\.|\")') {
    throw "The portable export requires Java 21, but the selected JDK reported: $javaVersionOutput"
}

New-Item -ItemType Directory -Path $outputRoot -Force | Out-Null
Assert-PathInsideOutput $stagingRoot
Assert-PathInsideOutput $zipPath
if (Test-Path -LiteralPath $stagingRoot) {
    Remove-Item -LiteralPath $stagingRoot -Recurse -Force
}
if (Test-Path -LiteralPath $zipPath) {
    Remove-Item -LiteralPath $zipPath -Force
}

$licenseRoot = Join-Path $appRoot "license"
New-Item -ItemType Directory -Path $licenseRoot -Force | Out-Null
Copy-Item -LiteralPath $sourceExe -Destination (Join-Path $appRoot "Axoli Creator.exe")
Copy-Item -LiteralPath $sourceReadme -Destination (Join-Path $appRoot "README.txt")
Copy-Item -LiteralPath $sourceIcon -Destination (Join-Path $appRoot "icon.ico")
Copy-Item -LiteralPath $sourceNotices -Destination (Join-Path $licenseRoot "THIRD-PARTY-NOTICES.txt")
Copy-Item -LiteralPath $blocklyLicense -Destination (Join-Path $licenseRoot "blockly-apache-2.0.txt")
Copy-Item -LiteralPath $jdkRoot -Destination (Join-Path $appRoot "jdk") -Recurse

$allowedEntries = @("Axoli Creator.exe", "README.txt", "icon.ico", "jdk", "license")
$unexpectedEntries = Get-ChildItem -LiteralPath $appRoot -Force |
    Where-Object { $allowedEntries -notcontains $_.Name }
if ($unexpectedEntries) {
    throw "Unexpected files entered the portable export: $($unexpectedEntries.Name -join ', ')"
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
    $stagingRoot,
    $zipPath,
    [System.IO.Compression.CompressionLevel]::Optimal,
    $false
)

$archive = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    $entryNames = @($archive.Entries | ForEach-Object { $_.FullName.Replace('\', '/') })
    foreach ($requiredEntry in @(
        "Axoli Creator/Axoli Creator.exe",
        "Axoli Creator/README.txt",
        "Axoli Creator/jdk/bin/java.exe",
        "Axoli Creator/jdk/bin/javac.exe",
        "Axoli Creator/license/THIRD-PARTY-NOTICES.txt",
        "Axoli Creator/license/blockly-apache-2.0.txt"
    )) {
        if ($entryNames -notcontains $requiredEntry) {
            throw "Portable ZIP verification failed; missing $requiredEntry"
        }
    }
    if ($entryNames | Where-Object { $_ -match '(^|/)(\.agents|\.git|node_modules|src|tests|services|\.wrangler)(/|$)' }) {
        throw "Portable ZIP verification found a development-only path."
    }
} finally {
    $archive.Dispose()
}

Remove-Item -LiteralPath $stagingRoot -Recurse -Force

$zipInfo = Get-Item -LiteralPath $zipPath
[pscustomobject]@{
    Path = $zipInfo.FullName
    Bytes = $zipInfo.Length
    MiB = [math]::Round($zipInfo.Length / 1MB, 1)
    Sha256 = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash
}
