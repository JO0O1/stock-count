# 화면 구성만 읽음. 아무것도 누르거나 바꾸지 않고, 화면 사진도 찍지 않음. 설치할 것 없음 (윈도우 기본 기능만 사용)
#   powershell -NoProfile -ExecutionPolicy Bypass -File look.ps1 -Process 프로그램이름 [-Title 제목일부]
# 표와 목록 안, 입력된 값은 읽지 않음. 글자 칸은 화면 용어가 있을 때만 보이고 숫자와 영문은 #으로 가림
param([Parameter(Mandatory = $true)][string]$Process, [string]$Title = '', [int]$Max = 1500, [int]$Seconds = 60)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [Windows.Automation.AutomationElement]; $walker = [Windows.Automation.TreeWalker]::ControlViewWalker
$ids = @(Get-Process | Where-Object { $_.ProcessName -like $Process } | ForEach-Object { $_.Id })
if (-not $ids) { Write-Output '프로그램이 켜져 있지 않습니다.'; exit 1 }
$stopAt = @('Table', 'DataGrid', 'List', 'Tree', 'DataItem', 'ListItem', 'TreeItem', 'Document')
$words = '조회|건수|총|합계|LOT|로트|창고|품번|품명|입고|기간|일자|엑셀|완료|전체|공정|구분|설비|선택|조건'
$script:n = 0; $clock = [Diagnostics.Stopwatch]::StartNew()
function Mask([string]$s) { ($s -replace '[A-Za-z0-9]', '#') }
function Show($e, $depth) {
  if ($script:n -ge $Max -or $clock.Elapsed.TotalSeconds -gt $Seconds) { return }
  $script:n++
  try {
    $c = $e.Current; $type = $c.ControlType.ProgrammaticName -replace '^ControlType\.', ''
    # 파워셸에서는 일반 윈도우 칸이 모두 Pane으로 보이므로 창 종류 이름으로 구분. 이때 번호(id)는 실행할 때마다 바뀌는 값이라 설정에 쓸 수 없음
    if ($type -eq 'Pane' -and $c.ClassName -match 'BUTTON|EDIT|COMBOBOX|STATIC') { $type = @{ BUTTON = 'Button'; EDIT = 'Edit'; COMBOBOX = 'ComboBox'; STATIC = 'Text' }[$Matches[0].ToUpper()] }
    $name = [string]$c.Name
    if ($name -and $c.ClassName -match 'EDIT|COMBO|LIST') { $name = '(값 가림)' }
    elseif ($name) {
      if (@('Button', 'RadioButton', 'CheckBox', 'TabItem', 'MenuItem', 'SplitButton') -contains $type) { $name = $name -replace '\d', '#' }
      elseif (@('Text', 'Group', 'Pane', 'Custom', 'Header', 'HeaderItem') -contains $type -and $name -match $words) { $name = Mask $name }
      else { $name = "(가림 $($name.Length)자)" }
    }
    $does = @($e.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName -replace 'PatternIdentifiers\.Pattern$', '' }) -join ','
    Write-Output ('{0}{1} id=[{2}] name=[{3}] class=[{4}] fw=[{5}] hwnd={6} enabled={7} offscreen={8} can=[{9}]' -f ('  ' * $depth), $type, $c.AutomationId, $name, $c.ClassName, $c.FrameworkId, [int]($c.NativeWindowHandle -ne 0), $c.IsEnabled, $c.IsOffscreen, $does)
  } catch { Write-Output (('  ' * $depth) + '(읽을 수 없는 칸)'); return }
  if ($stopAt -contains $type) { return }
  $k = $walker.GetFirstChild($e)
  while ($k) { Show $k ($depth + 1); $k = $walker.GetNextSibling($k) }
}
$w = $walker.GetFirstChild($A::RootElement); $seen = 0
while ($w) {
  if ($ids -contains $w.Current.ProcessId -and $w.Current.Name -like "*$Title*") {
    $seen++; $p = Get-Process -Id $w.Current.ProcessId
    Write-Output "=== 창 $seen  프로그램=$($p.ProcessName).exe  제목=$(($w.Current.Name) -replace '\d', '#')"
    Show $w 0
  }
  $w = $walker.GetNextSibling($w)
}
Write-Output "창 $seen개, 칸 $($script:n)개, $([int]$clock.Elapsed.TotalSeconds)초$(if ($script:n -ge $Max -or $clock.Elapsed.TotalSeconds -gt $Seconds) { ' (중간에 멈춤)' })"
