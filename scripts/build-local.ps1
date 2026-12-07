# Compila la APK en este PC, la firma, la deja en la carpeta del proyecto
# y la instala en el móvil conectado por adb (si hay uno).
#   powershell -ExecutionPolicy Bypass -File scripts\build-local.ps1 [-NoInstall]
param([switch]$NoInstall)
$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

$env:JAVA_HOME = "C:\Users\Admin\Android\jdk\jdk-21.0.8+9"
$env:ANDROID_HOME = "C:\Users\Admin\Android\Sdk"
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
$firma = "C:\Users\Admin\Documents\BateriaInfo-FIRMA"

function Run($exe, [string[]]$a) {
  & $exe @a
  if ($LASTEXITCODE -ne 0) { throw "Falló: $exe $($a -join ' ')" }
}

# Versión: siempre mayor que la anterior para que se instale encima.
$v = [int](Get-Content version.txt -Raw).Trim() + 1
[IO.File]::WriteAllText("$PWD\version.txt", "$v`n")
Write-Host "== Versión 1.$v"

Run npm.cmd @("run", "build")
if (-not (Test-Path android)) { Run npx.cmd @("cap", "add", "android") }
Run python @("scripts/patch-android.py", "$v")
Run node @("scripts/make-icons.cjs")
Run npx.cmd @("cap", "sync", "android")

Push-Location android
try { Run .\gradlew.bat @("assembleRelease", "--console=plain") } finally { Pop-Location }

$bt = (Get-ChildItem "$env:ANDROID_HOME\build-tools" | Sort-Object { [version]$_.Name } | Select-Object -Last 1).FullName
$sin = "android\app\build\outputs\apk\release\app-release-unsigned.apk"
$ali = "android\app\build\outputs\apk\release\aligned.apk"
$apk = "bateria-info-1.$v.apk"
Run "$bt\zipalign.exe" @("-p", "-f", "4", $sin, $ali)
$env:KS_PASS = ((Get-Content "$firma\LEEME-CONTRASENA.txt" | Select-String "Contrasena:").ToString() -replace ".*Contrasena:\s*", "").Trim()
Run "$bt\apksigner.bat" @("sign", "--ks", "$firma\bateria-info.jks", "--ks-pass", "env:KS_PASS", "--ks-key-alias", "bateria", "--out", $apk, $ali)
Remove-Item Env:KS_PASS
Run "$bt\apksigner.bat" @("verify", $apk)
Write-Host "== APK lista: $PWD\$apk"

if ($NoInstall) { return }
Run adb @("install", "-r", $apk)
Run adb @("shell", "monkey", "-p", "io.github.animalnocturno.bateriainfo", "-c", "android.intent.category.LAUNCHER", "1")
Write-Host "== Instalada y abierta en el móvil"
