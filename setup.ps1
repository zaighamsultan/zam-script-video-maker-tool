# ZAM Video setup for Windows. Installs only what is missing, then prepares the user's video folder.
#   powershell -ExecutionPolicy Bypass -File setup.ps1
# The folder is "Zam-3d-Video-Maker-Cloud-Skill-Folder" on the Desktop; another one with -Folder "C:\my-videos"
param([string]$Folder = (Join-Path ([Environment]::GetFolderPath("Desktop")) "Zam-3d-Video-Maker-Cloud-Skill-Folder"))
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

function Update-Path {
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User") + ";" + $env:Path
}
function Install-Missing($name, $id) {
    Write-Host "Installing $name ..."
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw "winget is missing. Install 'App Installer' from the Microsoft Store, then run setup again." }
    winget install --id $id -e --silent --accept-source-agreements --accept-package-agreements
    Update-Path
}
function Find-Python {
    foreach ($v in "3.12", "3.13", "3.11") {
        if (Get-Command py -ErrorAction SilentlyContinue) {
            $old = $ErrorActionPreference; $ErrorActionPreference = "SilentlyContinue"
            $exe = & py "-$v" -c "import sys; print(sys.executable)" 2>$null
            $ErrorActionPreference = $old
            if ($LASTEXITCODE -eq 0 -and $exe) { return $exe }
        }
        $exe = "$env:LOCALAPPDATA\Programs\Python\Python$($v.Replace('.', ''))\python.exe"
        if (Test-Path $exe) { return $exe }
    }
}
function Assert-Ok($what) { if ($LASTEXITCODE -ne 0) { throw "$what did not work (see the lines above). Run setup again; it goes on where it stopped." } }

function Test-Node { if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $false }; return [int]((& node --version) -replace '^v(\d+).*', '$1') -ge 20 }
function Test-Ffmpeg { return [bool]((Get-Command ffmpeg -ErrorAction SilentlyContinue) -and (Get-Command ffprobe -ErrorAction SilentlyContinue)) }
function Test-Runtime { return Test-Path "$env:SystemRoot\System32\msvcp140.dll" }

# First say what is there and what will be installed, then install only that.
Update-Path
$programs = @(
    @{ Name = "Python"; Id = "Python.Python.3.12"; Test = { [bool](Find-Python) } },
    @{ Name = "Node.js 20 or newer"; Id = "OpenJS.NodeJS.LTS"; Test = { Test-Node } },
    @{ Name = "FFmpeg"; Id = "Gyan.FFmpeg"; Test = { Test-Ffmpeg } },
    @{ Name = "Microsoft C++ runtime"; Id = "Microsoft.VCRedist.2015+.x64"; Test = { Test-Runtime } }
)
Write-Host "Programs on this computer:"
foreach ($p in $programs) { $p.There = [bool](& $p.Test); Write-Host $(if ($p.There) { "  OK       $($p.Name)" } else { "  MISSING  $($p.Name): will be installed now" }) }
foreach ($p in $programs) {
    if ($p.There) { continue }
    Install-Missing $p.Name $p.Id
    if (-not (& $p.Test)) { throw "$($p.Name) is not found after the installation. Close this window, open a new PowerShell and run setup again. If it stays like this, install $($p.Name) by hand." }
}

$python = "$here\.venv\Scripts\python.exe"
if (Test-Path $python) {  # its Python was removed or renewed: build the folder again
    $old = $ErrorActionPreference; $ErrorActionPreference = "SilentlyContinue"; & $python -c "1" 2>$null; $ErrorActionPreference = $old
    if ($LASTEXITCODE -ne 0) { Remove-Item "$here\.venv" -Recurse -Force }
}
if (-not (Test-Path $python)) {
    $base = Find-Python
    & $base -m venv "$here\.venv"; Assert-Ok "The Python folder"
}
& $python -m pip install --quiet --disable-pip-version-check -r "$here\requirements.txt"; Assert-Ok "Python packages"

Push-Location "$here\renderer"
try {
    if (-not (Test-Path "node_modules\remotion")) { Write-Host "Installing the drawing packages (about 600 MB on the disk) ..."; npm.cmd ci --no-audit --no-fund; Assert-Ok "Drawing packages" }
    node render.mjs --browser; Assert-Ok "The drawing browser"
} finally { Pop-Location }

& $python -X utf8 "$here\run.py" setup --folder $Folder
if ($LASTEXITCODE -ne 0) { Write-Host "`nIf a line above says MISSING, run setup again. Otherwise only the keys are left: open $Folder\.env, write your keys after the = sign (ElevenLabs and Pixabay are enough), save." } else { Write-Host "`nSetup is complete." }
Write-Host "Then open Claude Code in $Folder, start a new chat and say what your video is about."
exit 0
