# Render every slide of a .pptx to PNG through PowerPoint itself (what teachers will actually see).
# Usage: powershell -File tools/render_deck.ps1 <deck.pptx> <outdir>
param([string]$Deck, [string]$Out)
$Deck = (Resolve-Path $Deck).Path
New-Item -ItemType Directory -Force $Out | Out-Null
$Out = (Resolve-Path $Out).Path
$pp = New-Object -ComObject PowerPoint.Application
$p = $pp.Presentations.Open($Deck, $true, $false, $false)
$i = 1
foreach ($s in $p.Slides) { $s.Export((Join-Path $Out ("s{0:D2}.png" -f $i)), 'PNG', 1280, 720); $i++ }
$p.Close()
$pp.Quit()
Write-Output "rendered $($i-1) slides to $Out"
