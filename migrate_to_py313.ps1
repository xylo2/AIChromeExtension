# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
<#
.SYNOPSIS
    Migre les environnements virtuels (.venv) vers Python 3.13
    et journalise integralement console et programmes externes.
#>

param(
    [string]$WorkspaceRoot = (Split-Path -Parent $PSScriptRoot),
    [string]$LogFile = "",
    [switch]$SkipTests
)

$ErrorActionPreference = "Continue"

if (-not $LogFile) {
    $LogFile = Join-Path $WorkspaceRoot "migration_py313.log"
}
Set-Content -Path $LogFile -Value "=== Debut migration : $(Get-Date) ===" -Encoding UTF8

# Affiche un message dans la console et l'ajoute au fichier log
function Write-Log {
    param(
        [string]$Message,
        [string]$Color = "White"
    )
    Write-Host $Message -ForegroundColor $Color
    Add-Content -Path $LogFile -Value $Message -Encoding UTF8
}

# Recherche un interpreteur Python 3.13 existant sur le systeme
function Find-Python313Exe {
    $candidates = @(
        (Join-Path $env:LOCALAPPDATA "Programs\Python\Python313\python.exe"),
        "C:\Program Files\Python313\python.exe",
        "C:\Python313\python.exe"
    )
    foreach ($cand in $candidates) {
        if (Test-Path $cand) { return $cand }
    }
    $pyCmd = Get-Command "py" -ErrorAction SilentlyContinue
    if ($pyCmd) {
        $out = & $pyCmd.Source -3.13 -c "import sys; print(sys.executable)" 2>$null
        if ($LASTEXITCODE -eq 0 -and $out) {
            return ($out | Select-Object -Last 1).Trim()
        }
    }
    $pythonCmd = Get-Command "python" -ErrorAction SilentlyContinue
    if ($pythonCmd) {
        $code = "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')"
        $ver = & $pythonCmd.Source -c $code 2>$null
        if ($LASTEXITCODE -eq 0 -and $ver -and ($ver | Select-Object -Last 1).Trim() -eq "3.13") {
            return $pythonCmd.Source
        }
    }
    return $null
}
# Retourne le chemin de Python 3.13 ou l'installe via winget
function Get-Python313 {
    $found = Find-Python313Exe
    if ($found) { return $found }

    Write-Log "[INFO] Python 3.13 non detecte. Installation via winget..." "Yellow"
    winget install --id Python.Python.3.13 -e --silent `
        --accept-package-agreements --accept-source-agreements 2>&1 | ForEach-Object { Write-Log "$_" }
    $found = Find-Python313Exe
    if (-not $found) {
        throw "Python 3.13 introuvable apres installation. Rouvrez PowerShell."
    }
    return $found
}

[string]$Py313Exe = Get-Python313
Write-Log "[OK] Interpreteur cible : $Py313Exe" "Green"
Write-Log "[OK] Racine workspace   : $WorkspaceRoot" "Green"
Write-Log "[OK] Fichier journal    : $LogFile" "Green"

$Projects = @(
    "TestsRunner", "ContactsNormalizer", "TextAnonymizer",
    "AudioTranscriber", "DocumentExtractor", "MediaReader",
    "AnonVault", "CareBreakAI", "tools"
)

$LocalPackages = @{
    "contact-normalizer" = Join-Path $WorkspaceRoot "ContactsNormalizer"
    "text-anonymizer"    = Join-Path $WorkspaceRoot "TextAnonymizer"
    "audio-transcriber"  = Join-Path $WorkspaceRoot "AudioTranscriber"
    "document-extractor" = Join-Path $WorkspaceRoot "DocumentExtractor"
}

$TestsRunnerDir = Join-Path $WorkspaceRoot "TestsRunner"
$GitHost        = "github" + ".com"
$TestsRunnerGit = "git+https://" + $GitHost + "/xylo2/TestsRunner.git"

foreach ($Proj in $Projects) {
    $ProjDir = Join-Path $WorkspaceRoot $Proj
    if (-not (Test-Path $ProjDir)) {
        Write-Log "[SKIP] Dossier introuvable : $ProjDir" "DarkGray"
        continue
    }

    Write-Log "`n==========================================" "Cyan"
    Write-Log " Migration de $Proj vers Python 3.13" "Cyan"
    Write-Log "==========================================" "Cyan"

    $VenvDir = Join-Path $ProjDir ".venv"
    $VenvPy  = Join-Path $VenvDir "Scripts\python.exe"

    if (Test-Path $VenvPy) {
        $BackupFile = Join-Path $env:TEMP "${Proj}_py310_freeze.txt"
        & $VenvPy -m pip freeze > $BackupFile 2>$null
        Write-Log "[INFO] Ancien pip freeze sauvegarde dans $BackupFile"
        Remove-Item -Recurse -Force $VenvDir -ErrorAction SilentlyContinue
    }

    & $Py313Exe -m venv $VenvDir 2>&1 | ForEach-Object { Write-Log "$_" }
    & $VenvPy -m pip install --upgrade pip setuptools wheel --quiet 2>&1 | ForEach-Object { Write-Log "$_" }
    if ($Proj -ne "TestsRunner") {
        if (Test-Path $TestsRunnerDir) {
            Write-Log "[EDITABLE] Installation locale de TestsRunner..."
            & $VenvPy -m pip install -e $TestsRunnerDir --quiet 2>&1 | ForEach-Object { Write-Log "$_" }
        } else {
            Write-Log "[GIT] Installation de TestsRunner depuis GitHub..."
            & $VenvPy -m pip install $TestsRunnerGit --quiet 2>&1 | ForEach-Object { Write-Log "$_" }
        }
    }

    foreach ($PkgName in $LocalPackages.Keys) {
        $LocalPath = $LocalPackages[$PkgName]
        if ($Proj -ne (Split-Path $LocalPath -Leaf) -and (Test-Path $LocalPath)) {
            $ReqFile = Join-Path $ProjDir "requirements.txt"
            $PyProj  = Join-Path $ProjDir "pyproject.toml"
            $NeedsPkg = $false
            if ((Test-Path $ReqFile) -and (Select-String -Path $ReqFile -SimpleMatch $PkgName -Quiet)) {
                $NeedsPkg = $true
            }
            if ((Test-Path $PyProj) -and (Select-String -Path $PyProj -SimpleMatch $PkgName -Quiet)) {
                $NeedsPkg = $true
            }
            if ($NeedsPkg) {
                Write-Log "[EDITABLE] Installation locale de $PkgName ($LocalPath)"
                & $VenvPy -m pip install -e $LocalPath --no-deps --quiet 2>&1 | ForEach-Object { Write-Log "$_" }
            }
        }
    }

    $PyProjectPath = Join-Path $ProjDir "pyproject.toml"
    $ReqTxtPath    = Join-Path $ProjDir "requirements.txt"

    if (Test-Path $PyProjectPath) {
        $HasDev = Select-String -Path $PyProjectPath -SimpleMatch "[project.optional-dependencies]" -Quiet
        if ($HasDev) {
            Write-Log "[PIP] Installation editable .[dev] pour $Proj..."
            & $VenvPy -m pip install -e "$ProjDir[dev]" 2>&1 | ForEach-Object { Write-Log "$_" }
        } elseif ($Proj -notin @("AnonVault", "CareBreakAI")) {
            Write-Log "[PIP] Installation editable . pour $Proj..."
            & $VenvPy -m pip install -e $ProjDir 2>&1 | ForEach-Object { Write-Log "$_" }
        }
    }

    if (Test-Path $ReqTxtPath) {
        Write-Log "[PIP] Installation depuis requirements.txt pour $Proj..."
        & $VenvPy -m pip install -r $ReqTxtPath 2>&1 | ForEach-Object { Write-Log "$_" }
        if (Select-String -Path $ReqTxtPath -SimpleMatch "nodeenv" -Quiet) {
            Write-Log "[NODEENV] Initialisation de Node.js dans le .venv de $Proj..." "Yellow"
            & $VenvPy -m nodeenv -p --prebuilt 2>&1 | ForEach-Object { Write-Log "$_" }
        }
    }

    if (-not $SkipTests) {
        $RunnerScript = Join-Path $ProjDir "tools\run_tests_clip.py"
        if (-not (Test-Path $RunnerScript)) {
            $RunnerScript = Join-Path $ProjDir "run_tests_clip.py"
        }
        if (Test-Path $RunnerScript) {
            Write-Log "[TEST] Execution de $RunnerScript..." "Yellow"
            & $VenvPy $RunnerScript --no-clipboard 2>&1 | ForEach-Object { Write-Log "$_" }
        }
    }
}

Write-Log "`n[TERMINE] Tous les projets ont ete migres vers Python 3.13 !" "Green"
