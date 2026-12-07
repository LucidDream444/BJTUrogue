$ErrorActionPreference = 'Stop'
$signingDirectory = Join-Path $env:LOCALAPPDATA 'BJTUrogueSigning'
$keyStore = Join-Path $signingDirectory 'release.jks'
$credentialsPath = Join-Path $signingDirectory 'credentials.xml'
New-Item -ItemType Directory -Force -Path $signingDirectory | Out-Null
if (-not (Test-Path -LiteralPath $keyStore)) {
  if (Test-Path -LiteralPath $credentialsPath) { throw 'Signing key missing; restore the original key instead of generating a replacement' }
  $random = New-Object byte[] 48
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($random); $rng.Dispose()
  $secure = ConvertTo-SecureString ([Convert]::ToBase64String($random)) -AsPlainText -Force
  $credential = New-Object System.Management.Automation.PSCredential('bjtu-release',$secure)
  $credential | Export-Clixml -LiteralPath $credentialsPath
  $env:ANDROID_KEYSTORE_PASSWORD = $credential.GetNetworkCredential().Password
  & "$env:JAVA_HOME/bin/keytool.exe" -genkeypair -keystore $keyStore -alias bjtu-release -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=BJTUrogue Release, O=BJTUrogue Team, C=CN' -storepass:env ANDROID_KEYSTORE_PASSWORD -keypass:env ANDROID_KEYSTORE_PASSWORD
  if ($LASTEXITCODE -ne 0) { throw 'Release signing key generation failed' }
} else {
  $credential = Import-Clixml -LiteralPath $credentialsPath
  $env:ANDROID_KEYSTORE_PASSWORD = $credential.GetNetworkCredential().Password
}
$env:ANDROID_KEYSTORE_PATH = $keyStore
$env:ANDROID_KEY_ALIAS = 'bjtu-release'
$env:ANDROID_KEY_PASSWORD = $env:ANDROID_KEYSTORE_PASSWORD
$env:VITE_API_BASE_URL = 'https://www.xyxy123.cn/rogue/api/'
try {
  & "$PSScriptRoot/../native/android/gradlew.bat" -p "$PSScriptRoot/../native/android" assembleRelease --console=plain
  if ($LASTEXITCODE -ne 0) { throw 'Android release build failed' }
} finally {
  Remove-Item Env:ANDROID_KEYSTORE_PASSWORD,Env:ANDROID_KEY_PASSWORD -ErrorAction SilentlyContinue
}
Write-Output "Permanent release key retained outside repository: $keyStore"
