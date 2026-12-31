# MES 현재고 조회와 엑셀 저장 (설치 없는 방식, 시험용). 설명은 ../README.md
#   mes.ps1 check   엑셀               엑셀만 검사
#   mes.ps1 compare 자동엑셀 수동엑셀   LOT별로 같은지 비교. 다른 개수만 보여 줌
#   mes.ps1 ready   설정               누르지 않고, 시작할 수 있는 상태인지만 봄
#   mes.ps1 marks   설정               누르지 않고, 전체 선택 칸이 바뀌는 것만 지켜봄
#   mes.ps1 run     설정 -Ok 시작       조회하고 저장. 실행할 때마다 사람이 확인해야 함
param([Parameter(Mandatory = $true)][ValidateSet('check', 'compare', 'ready', 'marks', 'run')][string]$What, [Parameter(Mandatory = $true)][string]$A, [string]$B = '', [string]$Ok = '')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -Path (Join-Path $PSScriptRoot 'mes.cs') -ReferencedAssemblies Accessibility, System.Core, System.Xml, System.Xml.Linq, System.Web.Extensions, System.IO.Compression
exit [Mes]::Start($What, $A, $B, $Ok)
