# MES 현재고 조회와 엑셀 저장 (설치 없는 방식, 시험용). 설명은 ../README.md
#   mes.ps1 check   엑셀               엑셀만 검사
#   mes.ps1 compare 자동엑셀 수동엑셀   LOT별로 같은지 비교. 다른 개수만 보여 줌
#   mes.ps1 ready   설정               누르지 않고, 시작할 수 있는 상태인지만 봄
#   mes.ps1 marks   설정               누르지 않고, 전체 선택 칸이 바뀌는 것만 지켜봄
#   mes.ps1 run     설정 -Ok 시작       조회하고 저장. 실행할 때마다 사람이 확인해야 함
#   mes.ps1 button 설정               "MES 재고 가져오기" 아이콘용. 순서를 보여 주고 run을 한 번 실행
param([Parameter(Mandatory = $true)][ValidateSet('check', 'compare', 'ready', 'marks', 'run', 'button')][string]$What, [Parameter(Mandatory = $true)][string]$A, [string]$B = '', [string]$Ok = '')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -Path (Join-Path $PSScriptRoot 'mes.cs') -ReferencedAssemblies Accessibility, System.Core, System.Xml, System.Xml.Linq, System.Web.Extensions, System.IO.Compression
if ($What -ne 'button') { exit [Mes]::Start($What, $A, $B, $Ok) }
# 아이콘을 누른 것이 시작 확인임. 한 번 누르면 한 번만 저장하고, 실패해도 다시 하지 않음
Write-Host "MES 재고 가져오기`n`n  1. MES에서 현재고조회 화면을 닫고 새로 엽니다. (빈 표여야 합니다)`n  2. 3초쯤 뒤 LOT별을 고릅니다.`n  3. 줄이 다 나오면 맨 위 '선택' 네모를 한 번 누릅니다.`n  4. 그다음은 손대지 마세요. 엑셀은 저절로 저장됩니다.`n"
$r = [Mes]::Start('run', $A, '', '시작')
if ($r -eq 0) { Write-Host "`n재고조사 관리자 화면에서 '새 재고 검토하기'를 누르세요. 아직 재고는 바뀌지 않았습니다." } else { Write-Host "`n저장하지 못했습니다. 재고조사 화면의 재고는 그대로입니다." }
try { Read-Host '엔터를 누르면 닫힙니다' | Out-Null } catch { }
exit $r
