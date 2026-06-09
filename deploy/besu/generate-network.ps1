$ErrorActionPreference = "Stop"

$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$besu = Resolve-Path $PSScriptRoot
$output = Join-Path $besu "networkFiles"
if (Test-Path $output) {
    $resolved = (Resolve-Path $output).Path
    if (-not $resolved.StartsWith($besu.Path)) {
        throw "Refusing to remove path outside deploy/besu: $resolved"
    }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}

$image = if ($env:BESU_IMAGE) { $env:BESU_IMAGE } else { "hyperledger/besu:26.5.0" }
docker run --rm -v "${besu}:/work" $image operator generate-blockchain-config `
    --config-file=/work/qbftConfigFile.json `
    --to=/work/networkFiles `
    --private-key-file-name=key

$keyDirectories = Get-ChildItem (Join-Path $output "keys") -Directory | Sort-Object Name
if ($keyDirectories.Count -ne 4) {
    throw "Expected four generated validator keys, found $($keyDirectories.Count)"
}
$nodes = Join-Path $output "nodes"
New-Item -ItemType Directory -Path $nodes -Force | Out-Null
for ($index = 0; $index -lt 4; $index++) {
    $target = Join-Path $nodes "validator-$($index + 1)"
    New-Item -ItemType Directory -Path $target -Force | Out-Null
    Copy-Item (Join-Path $keyDirectories[$index].FullName "key") $target
    Copy-Item (Join-Path $keyDirectories[$index].FullName "key.pub") $target
}

$bootnodePublicKey = (Get-Content (Join-Path $nodes "validator-1\key.pub") -Raw).Trim() -replace "^0x", ""
"BESU_IMAGE=$image`nBESU_BOOTNODE_PUBLIC_KEY=$bootnodePublicKey" |
    Set-Content (Join-Path $besu ".env") -Encoding ascii
Write-Host "Generated QBFT network under $output"
Write-Host "Start with: docker compose --env-file deploy/besu/.env -f deploy/besu/docker-compose.qbft.yml up -d"
