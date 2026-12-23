param(
  [string]$OutFile = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$Pkg = Get-Content (Join-Path $RepoRoot "package.json") -Raw | ConvertFrom-Json

if (-not $OutFile) {
  $OutFile = Join-Path $RepoRoot "$($Pkg.name)-$($Pkg.version).vsix"
}

if (-not (Test-Path (Join-Path $RepoRoot "node_modules"))) {
  Write-Host "node_modules missing; installing production dependencies..."
  Push-Location $RepoRoot
  try {
    npm install --omit=dev
  } finally {
    Pop-Location
  }
}

$StageRoot = Join-Path $RepoRoot ".vsix-stage.tmp"
if (Test-Path $StageRoot) { Remove-Item $StageRoot -Recurse -Force }
$ExtDir = Join-Path $StageRoot "extension"
New-Item -ItemType Directory -Path $ExtDir -Force | Out-Null

foreach ($item in @("package.json", "README.md", "LICENSE.txt", "media", "out", "browser-helper", "node_modules")) {
  $src = Join-Path $RepoRoot $item
  if (Test-Path $src) {
    Copy-Item -Path $src -Destination (Join-Path $ExtDir $item) -Recurse -Force
  }
}

$ContentTypes = @'
<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json" ContentType="application/json"/>
  <Default Extension=".vsixmanifest" ContentType="text/xml"/>
  <Default Extension=".txt" ContentType="text/plain"/>
  <Default Extension=".svg" ContentType="image/svg+xml"/>
  <Default Extension=".js" ContentType="application/javascript"/>
  <Default Extension=".md" ContentType="text/markdown"/>
  <Default Extension=".ts" ContentType="video/mp2t"/>
  <Default Extension=".mjs" ContentType="application/javascript"/>
  <Default Extension=".cjs" ContentType="application/octet-stream"/>
  <Default Extension=".png" ContentType="image/png"/>
  <Default Extension=".yml" ContentType="text/yaml"/>
  <Default Extension=".lock" ContentType="application/octet-stream"/>
</Types>
'@

$EscapedDesc = [System.Security.SecurityElement]::Escape($Pkg.description)
$RepoUrl = [System.Security.SecurityElement]::Escape($Pkg.repository.url)
$HomeUrl = [System.Security.SecurityElement]::Escape($Pkg.homepage)
$BugsUrl = [System.Security.SecurityElement]::Escape($Pkg.bugs.url)

$Manifest = @"
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="$($Pkg.name)" Version="$($Pkg.version)" Publisher="$($Pkg.publisher)" />
    <DisplayName>$($Pkg.displayName)</DisplayName>
    <Description xml:space="preserve">$EscapedDesc</Description>
    <Tags>geeksforgeeks,dsa,cpp,step-by-step</Tags>
    <Categories>Other,Education</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="$($Pkg.engines.vscode)" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace" />
      <Property Id="Microsoft.VisualStudio.Code.ExecutesCode" Value="true" />
      <Property Id="Microsoft.VisualStudio.Services.Links.Source" Value="$RepoUrl" />
      <Property Id="Microsoft.VisualStudio.Services.Links.Getstarted" Value="$RepoUrl" />
      <Property Id="Microsoft.VisualStudio.Services.Links.GitHub" Value="$RepoUrl" />
      <Property Id="Microsoft.VisualStudio.Services.Links.Support" Value="$BugsUrl" />
      <Property Id="Microsoft.VisualStudio.Services.Links.Learn" Value="$HomeUrl" />
      <Property Id="Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown" Value="true" />
      <Property Id="Microsoft.VisualStudio.Services.Content.Pricing" Value="Free"/>
    </Properties>
    <License>extension/LICENSE.txt</License>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>
  </Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE.txt" Addressable="true" />
  </Assets>
</PackageManifest>
"@

[System.IO.File]::WriteAllText((Join-Path $StageRoot "[Content_Types].xml"), $ContentTypes, (New-Object System.Text.UTF8Encoding($false)))
[System.IO.File]::WriteAllText((Join-Path $StageRoot "extension.vsixmanifest"), $Manifest, (New-Object System.Text.UTF8Encoding($false)))

if (Test-Path $OutFile) { Remove-Item $OutFile -Force }

Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($StageRoot, $OutFile, [System.IO.Compression.CompressionLevel]::Optimal, $false)

Remove-Item $StageRoot -Recurse -Force
Write-Host "Built VSIX: $OutFile ($((Get-Item $OutFile).Length) bytes)"
