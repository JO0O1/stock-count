# 화면 구성만 읽음. 아무것도 누르거나 바꾸지 않고, 화면 사진도 찍지 않음. 설치할 것 없음 (윈도우 기본 기능만 사용)
#   powershell -NoProfile -ExecutionPolicy Bypass -File look.ps1 -Process 프로그램이름 [-Title 제목일부]
# -Detail 번호,번호 를 주면 그 칸만 자세히: 비었는지, 체크됐는지, 표의 줄 수, 안쪽 칸의 역할별 개수. 값 자체는 보여 주지 않음
# 입력된 값(Edit, 콤보, 목록)과 표 안쪽은 읽지 않음. 글자는 화면 용어나 개발용 이름처럼 보일 때만 보이고 나머지는 길이만 적음
param([Parameter(Mandatory = $true)][string]$Process, [string]$Title = '', [string]$Detail = '')
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies Accessibility -TypeDefinition @"
using System; using Accessibility; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
[ComImport, Guid("30cbe57d-d9d0-452a-ab13-7ac5ac4825ee"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IUia { void a(); void b(); void c(); [PreserveSig] int ElementFromHandle(IntPtr h, out IElem e); }
[ComImport, Guid("d22108aa-8ac5-49a5-837b-37bbb3d7591e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IElem { void a(); void b(); void c(); void d(); void e(); void f(); void g(); [PreserveSig] int GetCurrentPropertyValue(int id, [MarshalAs(UnmanagedType.Struct)] out object v); }
public static class Look {
  delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Each f, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] struct R { public int l, t, r, b; }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  static IUia uia = (IUia)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("ff48dba4-60ef-4201-aa87-54103eef594e")));
  public static IntPtr[] Tops(int pid) { var o = new List<IntPtr>(); EnumWindows((h, p) => { uint q; GetWindowThreadProcessId(h, out q); if (q == pid && IsWindowVisible(h)) o.Add(h); return true; }, IntPtr.Zero); return o.ToArray(); }
  public static IntPtr[] Kids(IntPtr w) { var o = new List<IntPtr>(); EnumChildWindows(w, (h, p) => { if (IsWindowVisible(h)) o.Add(h); return true; }, IntPtr.Zero); return o.ToArray(); }
  public static string Class(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  public static string Text(IntPtr h) { var s = new StringBuilder(256); GetWindowText(h, s, 256); return s.ToString(); }
  public static string Box(IntPtr h, IntPtr top) { R a, b; GetWindowRect(h, out a); GetWindowRect(top, out b); return (a.l - b.l) + "," + (a.t - b.t) + " " + (a.r - a.l) + "x" + (a.b - a.t); }
  [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr h, uint id, ref Guid g, [MarshalAs(UnmanagedType.Interface)] out object o);
  [DllImport("oleacc.dll")] static extern int AccessibleChildren(IAccessible a, int start, int n, [Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 2)] object[] kids, out int got);
  // 접근성 트리의 역할과 개수. 이름은 선택 항목(라디오)에만 돌려줌
  public static void Tree(IntPtr h, List<string> o) { var g = new Guid("618736e0-3c3d-11cf-810c-00aa00389b71"); object x; if (AccessibleObjectFromWindow(h, 0xFFFFFFFC, ref g, out x) == 0 && x is IAccessible) Walk((IAccessible)x, 0, o); }
  static void Walk(IAccessible a, int depth, List<string> o) {
    int n = 0; try { n = a.accChildCount; } catch { }
    o.Add(new string(' ', depth * 2) + "역할 " + Try(() => a.get_accRole(0)) + " 안쪽 " + n + "개");
    if (n <= 0 || depth >= 3 || o.Count > 60) return;
    var kids = new object[Math.Min(n, 200)]; int got; if (AccessibleChildren(a, 0, kids.Length, kids, out got) < 0) return;
    var roles = new SortedDictionary<string, int>(); int deep = 0;
    for (int i = 0; i < got; i++) {
      var k = kids[i] as IAccessible; string role = k != null ? Try(() => k.get_accRole(0)) : Try(() => a.get_accRole(kids[i]));
      if (role == "45") o.Add(new string(' ', depth * 2 + 2) + "선택 항목 이름=" + (k != null ? Try(() => k.get_accName(0)) : Try(() => a.get_accName(kids[i]))) + " 선택됨=" + ((Num(k != null ? Try(() => k.get_accState(0)) : Try(() => a.get_accState(kids[i]))) & 16) != 0));
      int c; roles.TryGetValue(role, out c); roles[role] = c + 1;
      if (k != null && deep < 6 && c < 2) { deep++; Walk(k, depth + 1, o); }
    }
    foreach (var r in roles) o.Add(new string(' ', depth * 2 + 2) + "역할 " + r.Key + " 칸 " + r.Value + "개");
  }
  static int Num(string s) { int n; int.TryParse(s, out n); return n; }
  static string Try(Func<object> f) { try { return Convert.ToString(f()); } catch { return "?"; } }
  public static object[] Props(IntPtr h, int[] ids) { IElem e; var o = new object[ids.Length]; if (uia.ElementFromHandle(h, out e) != 0 || e == null) return null; for (int i = 0; i < ids.Length; i++) { object v; o[i] = e.GetCurrentPropertyValue(ids[i], out v) == 0 ? v : null; } return o; }
}
"@
$kinds = @{ 50000 = 'Button'; 50002 = 'CheckBox'; 50003 = 'ComboBox'; 50004 = 'Edit'; 50008 = 'List'; 50013 = 'RadioButton'; 50018 = 'Tab'; 50020 = 'Text'; 50021 = 'ToolBar'; 50025 = 'Custom'; 50026 = 'Group'; 50028 = 'DataGrid'; 50032 = 'Window'; 50033 = 'Pane'; 50036 = 'Table' }
$words = '조회|건수|총|합계|LOT|로트|창고|품번|품명|입고|기간|일자|엑셀|완료|전체|공정|구분|설비|선택|조건|닫기|저장|출력|인쇄|삭제|추가|초기화|신규|재고'
function Safe([string]$s) {
  if (-not $s) { return '' }
  if ($s.Length -le 40 -and $s -match '^[A-Za-z_][A-Za-z_ ]*\d{0,3}$') { return $s }   # 개발용 이름 (btnQuery, button1)
  if ($s -match $words) { return ($s -replace '[A-Za-z0-9]', '#') }
  return "(가림 $($s.Length)자)"
}
$ids = @(Get-Process | Where-Object { $_.ProcessName -like $Process } | ForEach-Object { $_.Id })
if (-not $ids) { Write-Output '프로그램이 켜져 있지 않습니다.'; exit 1 }
$seen = 0; $n = 0
foreach ($id in $ids) { foreach ($top in [Look]::Tops($id)) {
  if ([Look]::Text($top) -notlike "*$Title*") { continue }
  $seen++; Write-Output "=== 창 $($seen)  제목=$([Look]::Text($top) -replace '\d', '#')  class=$([Look]::Class($top))  크기=$([Look]::Box($top, $top))"
  $depth = @{ [string]$top = 0 }
  foreach ($h in [Look]::Kids($top)) {
    if ($Detail) {
      $p = [Look]::Props($h, @(30011, 30045, 30093, 30086, 30029, 30062, 30063, 30010))
      if (-not $p -or ($Detail -split ',') -notcontains [string]$p[0]) { continue }
      $n++; $value = [string]$p[1]; if (-not $value) { $value = [string]$p[2] }
      Write-Output "--- $($p[0]) 비었음=$(-not $value.Trim()) 체크=$($p[3]) 켜짐=$($p[7]) 표기능=$($p[4]) 줄=$($p[5]) 칸=$($p[6])"
      $o = New-Object 'System.Collections.Generic.List[string]'; [Look]::Tree($h, $o)
      $o | ForEach-Object { Write-Output ('    ' + $(if ($_ -match '이름=(.*) 선택됨') { $_.Replace($Matches[1], (Safe $Matches[1])) } else { $_ })) }
      continue
    }
    $n++; $up = [string][Look]::GetParent($h); $d = 1 + [int]$depth[$up]; $depth[[string]$h] = $d
    $class = [Look]::Class($h)
    # 컨트롤 종류, 고정 번호(id), 켜짐, 접근성 역할, 상태, 기본 동작, 단축키, 이름. 값(Value)은 읽지 않음
    $p = [Look]::Props($h, @(30003, 30011, 30010, 30095, 30096, 30100, 30107, 30005, 30031, 30079))
    if (-not $p) { Write-Output (('  ' * $d) + "(읽을 수 없는 칸) class=$class"); continue }
    $kind = $kinds[[int]$p[0]]; if (-not $kind) { $kind = [string]$p[0] }
    $name = if ($class -match 'EDIT|COMBO|LIST' -or $kind -match 'Edit|ComboBox|List|Table|DataGrid') { '(값 가림)' } else { Safe ([string]$p[7]) }
    $auto = if ([string]$p[1] -match '^\d+$') { '(숫자)' } else { Safe ([string]$p[1]) }
    Write-Output ("{0}{1} id=[{2}] name=[{3}] class=[{4}] 위치={5} enabled={6} role={7} state={8} 동작=[{9}] 단축키=[{10}] invoke={11} select={12}" -f ('  ' * $d), $kind, $auto, $name, ($class -replace '\.app\..*$', ''), [Look]::Box($h, $top), $p[2], $p[3], $p[4], (Safe ([string]$p[5])), (Safe ([string]$p[6])), $p[8], $p[9])
  }
} }
Write-Output "창 $($seen)개, 칸 $($n)개"
