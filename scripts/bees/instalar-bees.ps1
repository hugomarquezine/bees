# Bees: instala o Bees para o seu usuário do Windows (sem precisar de admin).
# Copia bees.exe para %LOCALAPPDATA%\Programs\bees e cria o atalho "Bees" no menu Iniciar.
# Rode com: botão direito > "Executar com o PowerShell", ou
#   powershell -ExecutionPolicy Bypass -File .\instalar-bees.ps1
# Suas configurações ficam em %USERPROFILE%\.config\bees. Na primeira vez que o
# Bees abre, ele copia as do Herdr (%USERPROFILE%\.config\herdr-app), sem mexer nelas.
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dir = Join-Path $env:LOCALAPPDATA "Programs\bees"
New-Item -ItemType Directory -Path $dir -Force | Out-Null
foreach ($f in "bees.exe", "bees.svg", "LICENSE", "NOTICE", "THIRD-PARTY-NOTICES") {
    $src = Join-Path $here $f
    if (Test-Path -LiteralPath $src) { Copy-Item -LiteralPath $src -Destination $dir -Force }
}
$menu = Join-Path ([Environment]::GetFolderPath("Programs")) "Bees.lnk"
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($menu)
$link.TargetPath = Join-Path $dir "bees.exe"
$link.WorkingDirectory = $env:USERPROFILE
$link.Description = "Bees: seus agentes e terminais num lugar só"
$link.Save()
Write-Host "Bees instalado em $dir. Abra pelo menu Iniciar (Bees)."
