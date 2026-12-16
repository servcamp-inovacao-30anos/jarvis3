# Liga o WhatsApp do SAC sozinho (sem janela) toda vez que o Windows abre, e liga agora.
# Rode uma vez, de dentro da pasta do programa. Precisa do Node.js e do arquivo .env (SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY).
$ErrorActionPreference = 'Stop'
$pasta = $PSScriptRoot
if (-not (Test-Path (Join-Path $pasta '.env'))) { throw "Falta o arquivo .env em $pasta" }
if (-not (Test-Path (Join-Path $pasta 'node_modules'))) { Push-Location $pasta; npm install --omit=dev; Pop-Location }
$vbs = Join-Path ([Environment]::GetFolderPath('Startup')) 'WhatsApp SAC.vbs'
$linha = 'CreateObject("WScript.Shell").Run "cmd /c cd /d ""{0}"" && node server.js >> programa.log 2>&1", 0, False' -f $pasta
Set-Content -Path $vbs -Value $linha -Encoding ASCII
Start-Process wscript.exe -ArgumentList "`"$vbs`""
Write-Host "Pronto. O programa esta ligado e vai abrir sozinho com o Windows. Registro em $pasta\programa.log"
Write-Host "Para nao desligar sozinho: powercfg /change standby-timeout-ac 0"
