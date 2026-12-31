// MES 현재고 조회와 엑셀 저장 (설치 없는 방식). mes.ps1이 불러서 씀. 설명은 ../README.md
//
// 안전 규칙
// - 좌표를 쓰지 않음. 설정에 적은 번호의 칸을 정확히 하나 찾고 역할이 단추일 때만 그 단추의 기본 동작을 실행
// - 누르는 것은 조회, 엑셀, 저장 창의 저장 세 가지뿐. 조건은 읽기만 하고 바꾸지 않음
// - 재고 표가 0줄인 새 화면에서만 시작. 그래서 조회 뒤에 보이는 줄은 이번에 조회한 것
// - 예상과 다르면 더 누르지 않고 멈춤. 있는 파일을 덮어쓰지 않음
using Accessibility;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Xml;
using System.Xml.Linq;

public class Stop : Exception { public Stop(string m) : base(m) { } }

[ComImport, Guid("30cbe57d-d9d0-452a-ab13-7ac5ac4825ee"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IUia { void a(); void b(); void c(); [PreserveSig] int ElementFromHandle(IntPtr h, out IElem e); }
[ComImport, Guid("d22108aa-8ac5-49a5-837b-37bbb3d7591e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IElem { void a(); void b(); void c(); void d(); void e(); void f(); void g(); [PreserveSig] int GetCurrentPropertyValue(int id, [MarshalAs(UnmanagedType.Struct)] out object v); }

static class Win {
  public delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Each f, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsChild(IntPtr parent, IntPtr h);
  [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr r);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint flags, uint ms, out IntPtr r);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, StringBuilder l, uint flags, uint ms, out IntPtr r);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr h, uint id, ref Guid g, [MarshalAs(UnmanagedType.Interface)] out object o);
  [DllImport("oleacc.dll")] static extern int AccessibleChildren(IAccessible a, int start, int n, [Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 2)] object[] kids, out int got);

  public static List<IntPtr> Tops(int pid) {
    var o = new List<IntPtr>();
    EnumWindows((h, p) => { uint q; GetWindowThreadProcessId(h, out q); if (q == pid && IsWindowVisible(h)) o.Add(h); return true; }, IntPtr.Zero);
    return o;
  }
  // 말풍선처럼 제목 없는 보조 창은 알림으로 보지 않음
  public static bool Helper(IntPtr h) { return Title(h) == "" && (GetWindowLong(h, -20) & (0x80 | 0x08000000)) != 0; }
  public static List<IntPtr> Kids(IntPtr w) {
    var o = new List<IntPtr>();
    EnumChildWindows(w, (h, p) => { if (IsWindowVisible(h)) o.Add(h); return true; }, IntPtr.Zero);
    return o;
  }
  public static string Class(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  public static string Title(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
  // 응답하지 않으면 false. 창이 바쁜 동안 다른 읽기가 막히지 않게 먼저 물어봄
  public static bool Alive(IntPtr h) { IntPtr r; return SendMessageTimeout(h, 0, IntPtr.Zero, IntPtr.Zero, 2, 500, out r) != IntPtr.Zero; }
  public static IntPtr Ask(IntPtr h, uint m) { IntPtr r; return SendMessageTimeout(h, m, IntPtr.Zero, IntPtr.Zero, 2, 3000, out r) == IntPtr.Zero ? IntPtr.Zero : r; }
  // 전체 선택 뒤 바꿔 넣기. 글자만 바꾸면(WM_SETTEXT) 저장 창이 바뀐 것을 모르고 처음 이름으로 저장함
  public static bool SetText(IntPtr h, string s) { IntPtr r; return SendMessageTimeout(h, 0x00B1, IntPtr.Zero, (IntPtr)(-1), 2, 3000, out r) != IntPtr.Zero && SendMessageTimeout(h, 0x00C2, (IntPtr)1, s, 2, 3000, out r) != IntPtr.Zero; }
  public static string GetText(IntPtr h) { IntPtr r; var s = new StringBuilder(1024); SendMessageTimeout(h, 0x000D, (IntPtr)1024, s, 2, 3000, out r); return s.ToString(); }

  static IUia uia;
  public static string Id(IntPtr h) {
    if (uia == null) uia = (IUia)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("ff48dba4-60ef-4201-aa87-54103eef594e")));
    IElem e; object v;
    return uia.ElementFromHandle(h, out e) == 0 && e != null && e.GetCurrentPropertyValue(30011, out v) == 0 ? Convert.ToString(v) : "";
  }
  public static IAccessible Acc(IntPtr h) {
    var g = new Guid("618736e0-3c3d-11cf-810c-00aa00389b71"); object x;
    if (AccessibleObjectFromWindow(h, 0xFFFFFFFC, ref g, out x) != 0 || !(x is IAccessible)) throw new Stop("화면의 칸을 읽을 수 없습니다.");
    return (IAccessible)x;
  }
  public static List<object> AccKids(IAccessible a) {
    int n = a.accChildCount; if (n <= 0) return new List<object>();
    if (n > 1000) throw new Stop("화면 구성이 예상과 다릅니다.");
    var k = new object[n]; int got; AccessibleChildren(a, 0, n, k, out got);
    return k.Take(got).ToList();
  }
  public static int Role(IAccessible a, object kid) { var k = kid as IAccessible; return Convert.ToInt32(k != null ? k.get_accRole(0) : a.get_accRole(kid)); }
  public static int State(IAccessible a, object kid) { var k = kid as IAccessible; return Convert.ToInt32(k != null ? k.get_accState(0) : a.get_accState(kid)); }
  public static string Name(IAccessible a, object kid) { var k = kid as IAccessible; return ((k != null ? k.get_accName(0) : a.get_accName(kid)) ?? "").Trim(); }
}

public class Config {
  public bool allowed_by_company, human_query;  // human_query: 조회는 사람이 하고 도구는 지켜본 뒤 엑셀만 누름
  public string folder, process, title, screen, query, export, grid, save_title = "다른 이름으로 저장|Save As", progress, check_column, check_on;  // progress: 엑셀을 쓰는 동안 저절로 떴다 사라지는 진행 창의 제목
   // 전체 선택 칸 이름과, 켜졌을 때 읽히는 글자
  public Dictionary<string, string> choice;   // 선택 칸 번호 -> 선택돼 있어야 할 항목 이름 (LOT별)
  public List<string> empty, uncheck;         // 비어 있어야 할 입력 칸, 꺼져 있어야 할 체크 칸
  public double t_query = 120, t_wait = 360, t_dialog = 15, t_save = 120, settle = 3;

  static readonly Regex Bad = new Regex("save|add|del|upload|update|insert|new|저장|삭제|등록|추가", RegexOptions.IgnoreCase);
  public static Config Load(string path) {
    Config c;
    try { c = new JavaScriptSerializer().Deserialize<Config>(File.ReadAllText(path, Encoding.UTF8)); } catch (Exception) { throw new Stop("설정 파일을 읽을 수 없습니다."); }
    if (c == null) throw new Stop("설정 파일을 읽을 수 없습니다.");
    foreach (var f in new[] { c.folder, c.process, c.title, c.screen, c.query, c.export, c.grid, c.save_title }) if (string.IsNullOrWhiteSpace(f)) throw new Stop("설정에 빠진 칸이 있습니다.");
    if (c.choice == null || !c.choice.Values.Any(v => v.Contains("LOT"))) throw new Stop("설정에 LOT별 조회를 확인하는 칸이 없습니다.");
    if (c.empty == null || c.empty.Count == 0 || c.uncheck == null) throw new Stop("설정에 조회 조건을 확인하는 칸이 없습니다.");
    if (Bad.IsMatch(c.query) || Bad.IsMatch(c.export) || c.query == c.export) throw new Stop("설정의 조회나 엑셀 단추 번호가 알맞지 않습니다.");
    if (!string.IsNullOrEmpty(c.check_column) && (!c.human_query || string.IsNullOrEmpty(c.check_on))) throw new Stop("전체 선택이 필요한 화면은 사람이 조회하고 선택하는 방식(human_query, check_on)이어야 합니다.");
    if (c.settle < 1 || c.t_query <= 0 || c.t_dialog <= 0 || c.t_save <= 0) throw new Stop("설정의 시간이 알맞지 않습니다.");
    return c;
  }
}

class Screen {
  readonly Config c; int pid; IntPtr top; Dictionary<string, IntPtr> at; Thread press; Exception failed;
  public Screen(Config c) { this.c = c; }

  public void Attach() {
    var tops = new List<IntPtr>(); int n = 0;
    foreach (var p in Process.GetProcesses()) {
      if (!string.Equals(p.ProcessName, c.process, StringComparison.OrdinalIgnoreCase)) continue;
      foreach (var h in Win.Tops(p.Id)) if (Win.Title(h) == c.title) { tops.Add(h); pid = p.Id; n++; }
    }
    if (n != 1) throw new Stop(n == 0 ? "MES 창을 찾지 못했습니다. 로그인하고 현재고 조회 화면을 여세요." : "MES 창이 두 개 이상입니다. 하나만 남기세요.");
    top = tops[0];
    Calm();
    if (!Win.Alive(top)) throw new Stop("MES가 응답하지 않습니다.");
    var need = new List<string> { c.query, c.export, c.grid }; need.AddRange(c.choice.Keys); need.AddRange(c.empty); need.AddRange(c.uncheck);
    at = new Dictionary<string, IntPtr>(); var count = need.Distinct().ToDictionary(k => k, k => 0);
    foreach (var h in Win.Kids(top)) { var id = Win.Id(h); if (count.ContainsKey(id)) { count[id]++; at[id] = h; } }
    var wrong = count.Count(k => k.Value != 1);
    if (wrong > 0) throw new Stop("화면 구성이 설정과 다릅니다. 찾지 못하거나 두 개 이상인 칸 " + wrong + "개.");
    if (Win.Role(Win.Acc(at[c.grid]), 0) != 24) throw new Stop("재고 표가 예상한 종류가 아닙니다.");
    Active();
  }

  // 위쪽 단추는 지금 앞에 있는 화면에 작동하므로, 재고 표가 있는 화면이 앞에 있는지 봄
  void Active() {
    var mdi = Win.Kids(top).Where(h => Win.Class(h).IndexOf("MDICLIENT", StringComparison.OrdinalIgnoreCase) >= 0).ToList();
    if (mdi.Count != 1) throw new Stop("화면 구성이 설정과 다릅니다.");
    var front = Win.Ask(mdi[0], 0x0229);
    if (front == IntPtr.Zero || Win.Title(front) != c.screen || !Win.IsChild(front, at[c.grid])) throw new Stop("현재고 조회 화면이 맨 앞에 있지 않습니다.");
  }

  // 저장을 누른 뒤에만, 제목이 똑같고 MES 본창에 딸린 진행 창을 기다려 줌. 그 밖의 창은 모두 멈춤
  bool saving;
  bool IsProgress(IntPtr h) { return saving && !string.IsNullOrEmpty(c.progress) && Win.Title(h) == c.progress && Win.GetWindow(h, 4) == top && Win.Class(h).StartsWith("WindowsForms10"); }
  public bool Writing() { return Win.Tops(pid).Any(IsProgress); }
  public void Saved() { saving = false; }
  // 0.7초 뒤에도 그대로 남아 있는 창만 셈. 떴다가 바로 닫히는 창은 닫히는 순간 제목이나 소유 창이 비어 보여 잘못 멈출 수 있음.
  // 기다리는 동안에는 아무것도 누르지 않음
  public List<IntPtr> Others() {
    var a = Look(); if (a.Count == 0) return a;
    Thread.Sleep(700); var b = Look(); return a.Where(b.Contains).ToList();
  }
  List<IntPtr> Look() { return Win.Tops(pid).Where(h => h != top && !Win.Helper(h) && !IsProgress(h)).ToList(); }
  public void Calm() {
    var w = Others(); if (w.Count == 0) return;
    // 원인을 알 수 있게 창의 종류를 남김 (PC 안의 실행기록에만)
    Seen = string.Join(" | ", w.Select(h => "제목=" + Win.Title(h) + " 종류=" + Win.Class(h) + " 본창소속=" + (Win.GetWindow(h, 4) == top)));
    throw new Stop("예상하지 못한 창이 있습니다. MES에서 직접 확인하세요.");
  }
  public string Seen;

  public void Conditions(bool chosen = true) {
    Active();
    if (chosen) foreach (var k in c.choice) {
      var a = Win.Acc(at[k.Key]);
      var on = Win.AccKids(a).Where(x => Win.Role(a, x) == 45 && (Win.State(a, x) & 16) != 0).Select(x => Win.Name(a, x)).ToList();
      if (on.Count != 1 || on[0] != k.Value) throw new Stop("조회 조건이 다릅니다: " + k.Value + " 선택. MES에서 직접 고친 뒤 다시 하세요.");
    }
    foreach (var id in c.empty) {
      // 겉 칸이 아니라 실제로 글자가 들어가는 안쪽 입력 칸을 읽음
      var edits = new[] { at[id] }.Concat(Win.Kids(at[id])).Where(h => Regex.IsMatch(Win.Class(h), @"(^|\.)EDIT(\.|$)", RegexOptions.IgnoreCase)).ToList();
      if (edits.Count != 1) throw new Stop("조건 칸을 읽을 수 없습니다.");
      if (Win.GetText(edits[0]).Trim() != "") throw new Stop("조회 조건이 비어 있지 않습니다. MES에서 직접 지운 뒤 다시 하세요.");
    }
    foreach (var id in c.uncheck) {
      var a = Win.Acc(at[id]);
      if (Win.Role(a, 0) != 44 || (Win.State(a, 0) & (16 | 32)) != 0) throw new Stop("꺼져 있어야 할 체크가 켜져 있습니다. MES에서 직접 끈 뒤 다시 하세요.");
    }
  }

  // 표의 줄 수. 응답하지 않는 동안은 null
  public int? Rows() {
    if (!Win.Alive(top)) return null;
    var g = Win.Acc(at[c.grid]); var data = Win.AccKids(g).Where(k => k is IAccessible && Win.Role(g, k) == 10).ToList();
    if (data.Count != 1) throw new Stop("재고 표의 줄 수를 읽을 수 없습니다.");
    return ((IAccessible)data[0]).accChildCount;
  }

  // 전체 선택 칸(예: 선택)의 상태를 줄 몇 개에서 읽음. 다른 칸의 값은 읽지 않음
  public List<string> Marks(string column, int samples) {
    if (!Win.Alive(top)) return null;
    var g = Win.Acc(at[c.grid]); var parts = Win.AccKids(g).OfType<IAccessible>().ToList();
    IAccessible data = parts.Single(p => Win.Role(p, 0) == 10); int col = -1;
    foreach (var p in parts.Where(p => Win.Role(p, 0) == 28)) {
      var heads = Win.AccKids(p); var i = heads.FindIndex(h => Win.Role(p, h) == 25 && Win.Name(p, h) == column);
      if (i >= 0) { if (col >= 0) throw new Stop("선택 칸이 두 개 이상입니다."); col = i; }
    }
    if (col < 0) throw new Stop("표에서 선택 칸을 찾지 못했습니다.");
    int n = data.accChildCount; var o = new List<string>();
    foreach (var i in Enumerable.Range(0, Math.Min(samples, n)).Select(k => samples < 2 ? 0 : (int)((long)k * (n - 1) / (Math.Min(samples, n) - 1 < 1 ? 1 : Math.Min(samples, n) - 1)))) {
      var row = data.get_accChild(i + 1) as IAccessible; if (row == null) throw new Stop("표의 줄을 읽을 수 없습니다.");
      var cells = Win.AccKids(row); if (cells.Count <= col) throw new Stop("표의 줄을 읽을 수 없습니다.");
      var cell = cells[col]; var k2 = cell as IAccessible; string v = "";
      try { v = ((k2 != null ? k2.get_accValue(0) : row.get_accValue(cell)) ?? "").Trim(); } catch (Exception) { v = "?"; }
      o.Add((v.Length <= 9 && Regex.IsMatch(v, "^[A-Za-z01?가-힣 ]*$") ? v : "(" + v.Length + "자)") + "/" + (Win.State(row, cell) & 0x30));
    }
    return o;
  }

  // 전체 선택이 필요한 화면이면 모두 켜졌는지. 기다릴 때는 줄 60개를 골고루, 누르기 직전에는 모든 줄을 봄. 필요 없으면 항상 true
  public bool Picked(bool all = false) {
    if (string.IsNullOrEmpty(c.check_column)) return true;
    var m = Marks(c.check_column, all ? int.MaxValue : 60); return m != null && m.Count > 0 && m.All(x => x.Split('/')[0] == c.check_on);
  }

  void Press(string id) {
    Pressing();
    var h = at[id];
    if (!Win.IsWindow(h) || !Win.IsWindowVisible(h) || Win.Id(h) != id) throw new Stop("눌러야 할 단추가 바뀌었습니다.");
    if (!Win.IsWindowEnabled(h) || Win.Role(Win.Acc(h), 0) != 43) throw new Stop("눌러야 할 단추가 꺼져 있거나 단추가 아닙니다.");
    // 단추가 연 창이 닫힐 때까지 돌아오지 않을 수 있어 따로 실행. 한 번만 누르고 다시 누르지 않음
    press = new Thread(() => { try { Win.Acc(h).accDoDefaultAction(0); } catch (Exception e) { failed = e; } });
    press.IsBackground = true; press.SetApartmentState(ApartmentState.MTA); press.Start();
  }
  void Pressing() { if (press != null && press.IsAlive) throw new Stop("앞에서 누른 단추가 아직 처리 중입니다."); }
  public bool Done() { if (failed != null) throw new Stop("단추를 누를 수 없었습니다. MES에서 직접 확인하세요."); return press == null || !press.IsAlive; }
  public bool Same() { return at != null && at.ContainsKey(c.grid) && at.Count > 0 && Win.IsWindow(at[c.grid]); }
  public void Query() { Press(c.query); }

  public void Export(string path) {
    Press(c.export);
    var t = Stopwatch.StartNew(); IntPtr d;
    while (true) {
      var w = Others(); if (failed != null) Done();
      if (w.Count > 1) throw new Stop("저장 창이 아닌 다른 창이 나왔습니다.");
      if (w.Count == 1) {
        if (Regex.IsMatch(Win.Title(w[0]), "^(" + c.save_title + ")$") && Win.Class(w[0]) == "#32770") { d = w[0]; break; }
        if (Win.Title(w[0]) != "" || t.Elapsed.TotalSeconds > 2) throw new Stop("저장 창이 아닌 다른 창이 나왔습니다.");
      }
      if (t.Elapsed.TotalSeconds > c.t_dialog) throw new Stop("저장 창이 나오지 않았습니다. 엑셀이 다른 곳에 저장됐는지 MES에서 확인하세요.");
      Thread.Sleep(200);
    }
    List<IntPtr> edit, ok;
    while (true) {
      var kids = Win.Kids(d);
      edit = kids.Where(h => Win.Class(h) == "Edit" && Win.GetDlgCtrlID(h) == 1001).ToList();
      ok = kids.Where(h => Win.Class(h) == "Button" && Win.GetDlgCtrlID(h) == 1).ToList();
      if (edit.Count == 1 && ok.Count == 1) break;
      if (t.Elapsed.TotalSeconds > c.t_dialog) throw new Stop("저장 창의 구성이 예상과 다릅니다.");
      Thread.Sleep(200);
    }
    Thread.Sleep(500);  // 창이 처음 파일 이름을 채운 뒤에 넣기
    if (!Win.SetText(edit[0], path) || Win.GetText(edit[0]) != path) throw new Stop("저장할 파일 이름이 제대로 들어가지 않았습니다.");
    saving = true;
    Win.PostMessage(ok[0], 0x00F5, IntPtr.Zero, IntPtr.Zero);
    t.Restart();
    while (Win.IsWindow(d) && Win.IsWindowVisible(d)) {
      // 덮어쓰기 확인 같은 창이 더 나오면 누르지 않고 멈춤
      if (Others().Count > 1 || t.Elapsed.TotalSeconds > c.t_dialog) throw new Stop("저장 창이 닫히지 않았습니다. 화면을 직접 확인하세요.");
      Thread.Sleep(200);
    }
  }
}

public static class Book {
  static readonly string[] Required = { "PART-NO", "품명", "LOT-NO", "수량", "공정명", "창고명", "스캔설비명" };
  static readonly Regex Lot = new Regex("^[A-Z]?[0-9]{8}[A-Z0-9]{3}[0-9]{6}$");
  static readonly XNamespace M = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  class Cell { public string text = ""; public double? num; public bool formula; }
  public class Result { public int lots, places; public double total; public Dictionary<string, Dictionary<string, string>> by; }

  static XDocument Xml(ZipArchive z, string name) {
    var e = z.GetEntry(name); if (e == null) return null;
    if (e.Length > 500L * 1024 * 1024) throw new Stop("엑셀 파일이 너무 큽니다.");
    using (var s = e.Open()) using (var r = XmlReader.Create(s, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null })) return XDocument.Load(r);
  }
  static string Runs(XElement e) { return string.Concat(e.Descendants(M + "t").Where(t => t.Parent.Name != M + "rPh").Select(t => t.Value)); }
  static int Col(string r) { int n = 0; foreach (var ch in r) { if (ch < 'A' || ch > 'Z') break; n = n * 26 + ch - 'A' + 1; } return n - 1; }

  static List<Dictionary<int, Cell>> Read(string path) {
    var size = new FileInfo(path).Length;
    if (size == 0) throw new Stop("파일이 비어 있습니다.");
    if (size > 50 * 1024 * 1024) throw new Stop("파일이 너무 큽니다. 현재고 파일인지 확인하세요.");
    try {
      using (var f = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read)) using (var z = new ZipArchive(f)) {
        var id = (string)Xml(z, "xl/workbook.xml").Descendants(M + "sheet").First().Attribute(R + "id");
        var to = (string)Xml(z, "xl/_rels/workbook.xml.rels").Root.Elements().First(x => (string)x.Attribute("Id") == id).Attribute("Target");
        var ss = Xml(z, "xl/sharedStrings.xml"); var words = ss == null ? new List<string>() : ss.Root.Elements(M + "si").Select(Runs).ToList();
        var o = new List<Dictionary<int, Cell>>();
        foreach (var row in Xml(z, to.StartsWith("/") ? to.Substring(1) : "xl/" + to).Descendants(M + "row")) {
          var d = new Dictionary<int, Cell>(); int next = 0;
          foreach (var x in row.Elements(M + "c")) {
            var at = (string)x.Attribute("r"); int i = at == null ? next : Col(at); next = i + 1;
            var t = (string)x.Attribute("t"); var v = (string)x.Element(M + "v") ?? ""; var c = new Cell(); double q;
            if (x.Element(M + "f") != null) { c.formula = true; c.text = "=" + x.Element(M + "f").Value; }
            else if (t == "s") c.text = words[int.Parse(v)].Trim();
            else if (t == "inlineStr") c.text = Runs(x).Trim();
            else { c.text = v.Trim(); if ((t == null || t == "n") && double.TryParse(v, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out q)) c.num = q; }
            d[i] = c;
          }
          o.Add(d);
        }
        return o;
      }
    } catch (Stop) { throw; } catch (Exception) { throw new Stop("엑셀 파일을 열 수 없습니다. 저장이 끝나지 않았거나 형식이 다릅니다."); }
  }

  public static Result Verify(string path, int? expect) {
    var rows = Read(path);
    int head = rows.FindIndex(r => r.Values.Any(c => c.text == "LOT-NO"));
    if (head < 0) throw new Stop("LOT-NO 칸이 없습니다. LOT별 조회가 아니거나 다른 파일입니다.");
    var names = rows[head].Where(k => k.Value.text != "").GroupBy(k => k.Value.text).ToDictionary(g => g.Key, g => g.Select(k => k.Key).ToList());
    var miss = Required.Where(n => !names.ContainsKey(n)).ToList(); if (miss.Count > 0) throw new Stop(string.Join(", ", miss) + " 칸이 없습니다.");
    if (Required.Any(n => names[n].Count > 1)) throw new Stop("같은 이름의 칸이 두 개 이상입니다.");
    var use = Required.Concat(new[] { "입고일" }.Where(n => names.ContainsKey(n) && names[n].Count == 1)).ToDictionary(n => n, n => names[n][0]);
    Func<Dictionary<int, Cell>, string, Cell> get = (r, n) => { Cell c; return r.TryGetValue(use[n], out c) ? c : new Cell(); };
    var bad = new Dictionary<string, int>(); Action<string> no = k => { int n; bad.TryGetValue(k, out n); bad[k] = n + 1; };
    var res = new Result { by = new Dictionary<string, Dictionary<string, string>>() }; var sums = new List<Cell>(); var places = new HashSet<string>(); int gap = 0;
    foreach (var r in rows.Skip(head + 1)) {
      string part = get(r, "PART-NO").text, lot = get(r, "LOT-NO").text.ToUpperInvariant(); var q = get(r, "수량");
      if (part == "" && lot == "") {
        gap++;
        if (r.Any(k => k.Key != use["수량"] && k.Value.text != "")) no("품번과 LOT 없이 다른 값만 있는 줄"); else if (q.text != "") sums.Add(q);
        continue;
      }
      if (gap > 0) { bad["품번과 LOT이 모두 빈 줄"] = gap; gap = 0; }  // 뒤에 재고 줄이 더 있으면 합계 줄이 아님
      if (part == "") no("품번이 빈 줄");
      if (lot == "") { no("LOT 번호가 빈 줄"); continue; }
      if (!Lot.IsMatch(lot)) no("LOT 번호 형식이 다른 줄");
      if (q.num == null || !(q.num > 0 && q.num < 1e9)) no("수량이 숫자가 아니거나 0 이하인 줄"); else res.total += q.num.Value;
      if (get(r, "창고명").text == "") no("창고가 빈 줄");
      places.Add(get(r, "창고명").text);
      if (res.by.ContainsKey(lot)) no("두 번 이상 나온 LOT");
      res.by[lot] = use.Keys.Where(n => n != "LOT-NO").ToDictionary(n => n, n => { var c = get(r, n); return c.num != null ? c.num.Value.ToString("R") : c.text; });
      res.lots++;
    }
    if (sums.Count > 1 || sums.Any(s => !(s.formula ? Regex.IsMatch(s.text, @"^=(SUBTOTAL|SUM)\(", RegexOptions.IgnoreCase) : s.num != null && Math.Abs(s.num.Value - res.total) < 0.01))) no("합계가 맞지 않는 줄");
    if (res.lots == 0) throw new Stop("재고 줄이 없습니다.");
    if (bad.Count > 0) throw new Stop("내용을 확인해야 합니다: " + string.Join(", ", bad.Select(k => k.Key + " " + k.Value + "개")));
    if (expect != null && expect != res.lots) throw new Stop("화면에는 " + expect + "줄인데 파일에는 LOT " + res.lots + "개입니다.");
    res.places = places.Count;
    return res;
  }

  // 다른 개수만 돌려주고 품번, LOT은 넣지 않음
  public static Dictionary<string, int> Compare(string a, string b) {
    var x = Verify(a, null).by; var y = Verify(b, null).by; var o = new Dictionary<string, int>(); Action<string> no = k => { int n; o.TryGetValue(k, out n); o[k] = n + 1; };
    foreach (var lot in x.Keys.Union(y.Keys)) {
      if (!y.ContainsKey(lot)) no("자동 파일에만 있는 LOT"); else if (!x.ContainsKey(lot)) no("수동 파일에만 있는 LOT");
      else foreach (var n in x[lot].Keys.Union(y[lot].Keys)) { string p, q; x[lot].TryGetValue(n, out p); y[lot].TryGetValue(n, out q); if (p != q) no(n + " 다름"); }
    }
    return o;
  }
}

public static class Mes {
  const string Manual = "이미 누른 단추가 MES에서 늦게 처리될 수 있습니다. MES 화면이 멈춘 뒤 확인하세요.\n수동으로 하려면 MES에서 LOT별, 전체 조건으로 조회한 뒤 엑셀로 저장해 관리자 화면에 올리세요.";

  static string Folder(string f) {
    if (!Regex.IsMatch(f, @"^[A-Za-z]:\\") || !Directory.Exists(f)) throw new Stop("저장 폴더는 이 PC에 있는 폴더의 전체 경로여야 합니다.");
    f = Path.GetFullPath(f).TrimEnd('\\');
    if (new DriveInfo(f.Substring(0, 1)).DriveType != DriveType.Fixed) throw new Stop("저장 폴더가 이 PC의 디스크가 아닙니다.");
    for (var d = new DirectoryInfo(f); d != null; d = d.Parent)
      if (Regex.IsMatch(d.Name, "onedrive|dropbox|google ?drive|구글 드라이브|icloud|mybox", RegexOptions.IgnoreCase) || (d.Parent != null && (d.Attributes & FileAttributes.ReparsePoint) != 0)) throw new Stop("저장 폴더가 인터넷과 동기화되거나 다른 곳으로 연결된 위치입니다.");
    foreach (System.Collections.DictionaryEntry e in Environment.GetEnvironmentVariables()) {
      var v = ((string)e.Value).TrimEnd('\\');
      if (((string)e.Key).StartsWith("OneDrive", StringComparison.OrdinalIgnoreCase) && v != "" && (f + "\\").StartsWith(v + "\\", StringComparison.OrdinalIgnoreCase)) throw new Stop("저장 폴더가 인터넷과 동기화되는 위치입니다.");
    }
    return f;
  }

  static string Now() { return DateTime.Now.ToString("yyyy-MM-ddTHH:mm:ss"); }

  static void Run(Config c) {
    var dir = Folder(c.folder); var log = new Dictionary<string, object> { { "result", "실패" }, { "step", "준비" }, { "started", Now() } };
    Action<string> step = s => { log["step"] = s; Console.WriteLine(" - " + s); };
    FileStream hold; string pending = null; Screen now_screen = null;
    try { hold = new FileStream(Path.Combine(dir, "실행중.lock"), FileMode.CreateNew, FileAccess.Write, FileShare.None, 1, FileOptions.DeleteOnClose); }
    catch (IOException) { throw new Stop("이미 실행 중입니다."); }
    using (hold) try {
      var s = new Screen(c);
      var t = Stopwatch.StartNew(); int last = 0; double since = 0;
      if (c.human_query) s = Watch(c, step, log, out last);
      else {
      step("MES 창 찾기"); s.Attach();
      step("조회 조건 확인"); s.Conditions();
      if (s.Rows() != 0) throw new Stop("재고 표에 이미 줄이 있습니다. 현재고 조회 화면을 닫고 새로 연 뒤 조회하지 말고 다시 하세요.");
      step("조회"); log["query_started"] = Now(); s.Query();
      t.Restart();
      while (true) {
        s.Calm(); var done = s.Done(); var n = s.Rows(); var now = t.Elapsed.TotalSeconds;
        if (!done || n == null || n == 0 || n != last) { last = n ?? 0; since = now; }
        else if (now - since >= c.settle) break;
        if (now > c.t_query) throw new Stop(last == 0 ? "조회 결과가 나오지 않았습니다." : "조회가 제시간에 끝나지 않았습니다.");
        Thread.Sleep(250);
      }
      }
      now_screen = s;
      log["query_finished"] = Now(); log["screen_rows"] = last;
      if (!s.Picked(true)) throw new Stop("선택되지 않은 줄이 있습니다.");
      s.Conditions(); s.Calm(); if (s.Rows() != last) throw new Stop("저장하기 전에 MES 화면이 바뀌었습니다.");
      step("엑셀 저장");
      var name = "현재고_" + DateTime.Now.ToString("yyyyMMdd_HHmmss") + "_" + Guid.NewGuid().ToString("N").Substring(0, 4) + ".xlsx";
      pending = Path.Combine(dir, "검사전_" + name);
      s.Export(pending);
      step("저장 완료 기다리기"); t.Restart(); long size = -1; since = 0;
      while (true) {
        s.Calm(); s.Done(); var f = new FileInfo(pending); long n = f.Exists ? f.Length : -1; var now = t.Elapsed.TotalSeconds;
        if (n != size || n <= 0 || s.Writing()) { size = n; since = now; }
        else if (now - since >= 2 && s.Done() && Free(pending)) break;
        if (now > c.t_save) throw new Stop("엑셀 저장이 제시간에 끝나지 않았습니다.");
        Thread.Sleep(250);
      }
      log["file_saved"] = Now(); s.Saved();
      s.Calm(); s.Conditions();
      if (s.Rows() != last) throw new Stop("저장하는 동안 MES 화면이 바뀌었습니다.");
      step("엑셀 검사"); var r = Book.Verify(pending, last);
      using (var h = SHA256.Create()) log["sha256"] = BitConverter.ToString(h.ComputeHash(File.ReadAllBytes(pending))).Replace("-", "").ToLowerInvariant();
      File.Move(pending, Path.Combine(dir, name)); pending = null;  // 같은 이름이 있으면 실패함
      log["result"] = "성공"; log["step"] = "끝"; log["file"] = name; log["lots"] = r.lots; log["warehouses"] = r.places; log["quantity"] = r.total;
      Console.WriteLine("\n성공했습니다. LOT " + r.lots.ToString("N0") + "개, 창고 " + r.places + "곳\n조회 시작: " + log["query_started"] + "\n조회 완료: " + log["query_finished"] + "\n파일 저장: " + log["file_saved"] + "\n파일: " + name);
    } catch (Stop e) { log["reason"] = e.Message; if (now_screen != null && now_screen.Seen != null) log["window"] = now_screen.Seen; throw; }
    catch (Exception e) { log["reason"] = "알 수 없는 오류 (" + e.GetType().Name + ")"; throw new Stop((string)log["reason"]); }
    finally {
      if (pending != null && File.Exists(pending)) {
        var keep = Path.Combine(dir, "사용금지_" + Path.GetFileName(pending).Substring(4));
        try { File.Move(pending, keep); log["kept"] = Path.GetFileName(keep); } catch (Exception) { log["kept"] = Path.GetFileName(pending); }
      }
      log["finished"] = Now();
      try { File.AppendAllText(Path.Combine(dir, "실행기록.jsonl"), new JavaScriptSerializer().Serialize(log) + "\n"); } catch (Exception) { Console.WriteLine("실행 기록을 남기지 못했습니다."); }
    }
  }
  // 사람이 조회하는 화면: 빈 표(0줄)를 먼저 본 같은 화면에서 줄이 생겨야만 이번 조회로 인정. 처음부터 있던 줄은 쓰지 않음
  static Screen Watch(Config c, Action<string> step, Dictionary<string, object> log, out int rows) {
    var t = Stopwatch.StartNew(); Screen s = null; bool zero = false; int last = 0; double since = 0; string said = "", why = "", noted = "";
    Action<string> say = m => { if (m != said) { said = m; step(m); } };
    while (t.Elapsed.TotalSeconds < c.t_wait) {
      try {
        if (s == null) { say("빈 현재고 조회 화면 기다리기"); zero = false; last = 0; s = new Screen(c); s.Attach(); }
        s.Calm(); var n = s.Rows(); var now = t.Elapsed.TotalSeconds;
        if (n == 0) { s.Conditions(false); zero = true; last = 0; log["query_started"] = Now(); say("빈 화면 확인. LOT별을 고르기를 기다리기"); }  // 마지막으로 0줄이던 시각
        else if (n != null && !zero) { why = "표에 이미 줄이 있습니다."; s = null; }
        else if (n != null) {
          s.Conditions();
          if (n != last) { last = n.Value; since = now; say("조회 완료 기다리기"); }
          else if (!s.Picked()) { since = t.Elapsed.TotalSeconds; say("전체 선택을 기다리기"); }
          else if (t.Elapsed.TotalSeconds - since >= c.settle) { log["query_by"] = "사람"; rows = last; return s; }
        }
      } catch (Exception e) {
        // 화면을 여닫거나 사람이 누르는 동안에는 잠깐 못 읽을 수 있음. 이때는 아무것도 누르지 않음
        // 빈 표를 본 바로 그 표가 남아 있으면 이어서 보고, 표가 바뀌었으면 처음부터 다시 봄
        why = e is Stop ? e.Message : "화면을 잠깐 읽지 못했습니다."; last = 0; since = t.Elapsed.TotalSeconds;
        if (why != noted) { noted = why; Console.WriteLine("   (기다림: " + why + ")"); }
        if (s == null || !s.Same()) s = null;
      }
      Thread.Sleep(300);
    }
    throw new Stop("빈 화면에서 조회되는 것을 보지 못했습니다. " + why);
  }
  static bool Free(string p) { try { using (new FileStream(p, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) return true; } catch (IOException) { return false; } }

  static int Go(string what, string a, string b, string ok) {
    try {
      if (what == "check") { var r = Book.Verify(a, null); Console.WriteLine("정상입니다. LOT " + r.lots.ToString("N0") + "개, 수량 합계 " + r.total.ToString("N2") + ", 창고 " + r.places + "곳"); return 0; }
      if (what == "compare") { var d = Book.Compare(a, b); Console.WriteLine(d.Count == 0 ? "두 파일이 LOT별로 모두 같습니다." : "다릅니다. " + string.Join(", ", d.Select(k => k.Key + " " + k.Value + "개"))); return d.Count == 0 ? 0 : 1; }
      var c = Config.Load(a);
      if (what == "ready") {  // 누르지 않고 시작할 수 있는 상태인지만 봄
        var s = new Screen(c); s.Attach(); s.Conditions(); var n = s.Rows();
        Console.WriteLine(n == 0 ? "시작할 수 있습니다. 창, 단추, 조건이 모두 맞고 표가 0줄입니다." : "창, 단추, 조건은 맞습니다. 표에 " + n + "줄이 있으니 화면을 닫고 새로 여세요."); return n == 0 ? 0 : 1;
      }
      if (what == "marks") {  // 누르지 않고 선택 칸이 바뀌는 것만 지켜봄
        var s = new Screen(c); s.Attach(); var t = Stopwatch.StartNew(); string last = "";
        while (t.Elapsed.TotalSeconds < c.t_wait) {
          string now; try { var one = Stopwatch.StartNew(); var m = s.Marks(c.check_column ?? "선택", 9); now = m == null ? last : m.Count + "줄 표본: " + string.Join(" ", m.GroupBy(x => x).Select(x => "[" + x.Key + "]x" + x.Count())); if (now != last) Console.WriteLine(DateTime.Now.ToString("HH:mm:ss") + " " + now + " (" + one.ElapsedMilliseconds + "ms)"); }
          catch (Exception e) { now = e is Stop ? e.Message : e.GetType().Name; if (now != last) Console.WriteLine(DateTime.Now.ToString("HH:mm:ss") + " " + now); if (!s.Same()) return 1; }
          last = now; Thread.Sleep(1000);
        }
        return 0;
      }
      if (!c.allowed_by_company) throw new Stop("회사 허용을 확인한 뒤 설정의 allowed_by_company를 true로 바꾸세요.");
      if (ok != "시작") { Console.WriteLine("시작하지 않았습니다. 사람이 확인한 뒤 -Ok 시작 을 붙여 실행하세요."); return 1; }
      Run(c); return 0;
    } catch (Stop e) { Console.WriteLine("\n멈췄습니다. " + e.Message + (what == "run" ? "\n" + Manual : "")); return 1; }
    catch (Exception e) { Console.WriteLine("\n멈췄습니다. 알 수 없는 오류 (" + e.GetType().Name + ")"); return 1; }
  }
  public static int Start(string what, string a, string b, string ok) {
    int r = 1; var t = new Thread(() => { r = Go(what, a, b, ok); }); t.SetApartmentState(ApartmentState.MTA); t.Start(); t.Join(); return r;
  }
}
