# ZAM Video setup for Windows. Installs only what is missing, then prepares the user's video folder.
#   powershell -ExecutionPolicy Bypass -File setup.ps1 -Folder "C:\Users\me\Videos\zam"
param([string]$Folder = (Get-Location).Path)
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

Update-Path
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Install-Missing "Node.js" "OpenJS.NodeJS.LTS" }
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) { Install-Missing "FFmpeg" "Gyan.FFmpeg" }

$python = "$here\.venv\Scripts\python.exe"
if (-not (Test-Path $python)) {
    $base = Find-Python
    if (-not $base) { Install-Missing "Python 3.12" "Python.Python.3.12"; $base = Find-Python }
    if (-not $base) { throw "Python was installed but is not found yet. Open a new window and run setup again." }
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
