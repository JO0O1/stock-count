# 시험용 가짜 창. 현장 화면과 같은 구조(위쪽 공용 단추 + 안쪽 화면, 일반 단추가 아닌 단추, 역할만 읽히는 표). 실제 MES와 관계없음
param([string]$Mode = 'good', [string]$Source = '')
$code = @"
using System; using System.Drawing; using System.IO; using System.Windows.Forms;
class Btn : Control {
  public Btn() { SetStyle(ControlStyles.UserPaint, true); }
  public void Hit() { if (Enabled) OnClick(EventArgs.Empty); }
  protected override AccessibleObject CreateAccessibilityInstance() { return new A(this); }
  class A : ControlAccessibleObject { Btn b; public A(Btn b) : base(b) { this.b = b; } public override AccessibleRole Role { get { return AccessibleRole.PushButton; } } public override string DefaultAction { get { return "Press"; } } public override void DoDefaultAction() { b.Hit(); } }
}
class Row : AccessibleObject { AccessibleObject up; Grid g; bool head, off; public Row(AccessibleObject up, Grid g, bool head, bool off) { this.up = up; this.g = g; this.head = head; this.off = off; }
  public override AccessibleObject Parent { get { return up; } } public override AccessibleRole Role { get { return AccessibleRole.Row; } } public override int GetChildCount() { return 3; }
  public override AccessibleObject GetChild(int i) { return new Cell(this, head ? AccessibleRole.ColumnHeader : AccessibleRole.Cell, head ? new[] { "창고명", "선택", "LOT-NO" }[i] : "", i == 1 ? (g.Picked && !off ? "선택" : "선택안됨") : "비밀값 50000"); } }
class Cell : AccessibleObject { AccessibleObject up; AccessibleRole r; string n, v; public Cell(AccessibleObject up, AccessibleRole r, string n, string v) { this.up = up; this.r = r; this.n = n; this.v = v; }
  public override AccessibleObject Parent { get { return up; } } public override AccessibleRole Role { get { return r; } } public override string Name { get { return n; } } public override string Value { get { return v; } set { } } }
class Item : AccessibleObject { AccessibleObject up; AccessibleRole r; string n; Func<bool> on; public Item(AccessibleObject up, AccessibleRole r, string n, Func<bool> on) { this.up = up; this.r = r; this.n = n; this.on = on; }
  public override AccessibleObject Parent { get { return up; } } public override AccessibleRole Role { get { return r; } } public override string Name { get { return n; } } public override AccessibleStates State { get { return on != null && on() ? AccessibleStates.Checked : AccessibleStates.None; } } }
class Grid : Control {
  public int Rows; public bool Picked; public int Skip = -1;
  protected override AccessibleObject CreateAccessibilityInstance() { return new A(this); }
  class A : ControlAccessibleObject { Grid g; Data d; public A(Grid g) : base(g) { this.g = g; d = new Data(this, g); } public override AccessibleRole Role { get { return AccessibleRole.Table; } } public override int GetChildCount() { return 2; } public override AccessibleObject GetChild(int i) { return i == 0 ? new Row(this, g, true, false) : (AccessibleObject)d; } }
  class Data : AccessibleObject { A up; Grid g; public Data(A up, Grid g) { this.up = up; this.g = g; } public override AccessibleObject Parent { get { return up; } } public override AccessibleRole Role { get { return AccessibleRole.Client; } } public override int GetChildCount() { return g.Rows; } public override AccessibleObject GetChild(int i) { return new Row(this, g, false, i == g.Skip); } }
}
class Choice : Control {
  public int Pick = 1;
  protected override AccessibleObject CreateAccessibilityInstance() { return new A(this); }
  class A : ControlAccessibleObject { Choice c; public A(Choice c) : base(c) { this.c = c; } public override AccessibleRole Role { get { return AccessibleRole.List; } } public override int GetChildCount() { return 2; } public override AccessibleObject GetChild(int i) { return new Item(this, AccessibleRole.RadioButton, i == 0 ? "품목별" : "LOT별", delegate { return c.Pick == i; }); } }
}
public class FakeMes : Form {
  bool began; string mode, source; Timer timer = new Timer(); Grid grid = new Grid();
  T Put<T>(Control to, T c, string id, string text, int x, int y, int w) where T : Control { c.Name = id; c.Text = text; c.SetBounds(x, y, w, 24); to.Controls.Add(c); return c; }
  void Say(string s, string title) { MessageBox.Show(this, s, title); }
  public FakeMes(string m, string s) {
    mode = m; source = s; Text = "모의 업무 화면"; ClientSize = new Size(900, 460); StartPosition = FormStartPosition.CenterScreen; IsMdiContainer = true;
    var bar = new Panel(); bar.Dock = DockStyle.Top; bar.Height = 60; Controls.Add(bar);
    var find = Put(bar, new Btn(), mode == "renamed" ? "SimOther" : "SimFind", "simpleButton1", 10, 10, 60); var xlsx = Put(bar, new Btn(), "SimXlsx", "simpleButton1", 80, 10, 60);
    var danger = Put(bar, new Btn(), "SimErase", "simpleButton1", 150, 10, 60); xlsx.Enabled = mode != "disabled";
    danger.Click += delegate { File.WriteAllText(source + ".danger", "x"); };
    int step = 0; Choice pick = null; Action open = delegate {
    var f = new Form(); f.Text = "모의 재고"; f.MdiParent = this; f.StartPosition = FormStartPosition.Manual; f.SetBounds(0, 0, 860, 380);
    pick = Put(f, new Choice(), "SimMode", "", 10, 10, 100); if (mode == "itemmode" || mode.StartsWith("human")) pick.Pick = 0; if (mode == "humanstale") pick.Pick = 1;
    foreach (var id in new[] { "SimPlace", "SimPart", "SimLot" }) { var outer = Put(f, new Panel(), id, "", 120 + 110 * (id.Length - 6), id == "SimPlace" ? 10 : 40, 100); Put(outer, new TextBox(), "", mode == "filtered" && id == "SimPart" ? "50000" : "", 0, 0, 90); }
    var date = Put(f, new CheckBox(), "SimDate", "입고일", 480, 10, 80); date.Checked = mode == "dated";
    grid = new Grid(); Put(f, grid, "SimGrid", "", 10, 80, 800); grid.Height = 280; if (mode == "prefilled" || mode == "humanstale" || (mode == "humanreopen" && step == 0)) grid.Rows = 30;
    f.Show(); };
    open();
    if (mode == "othertab") { var o = new Form(); o.Text = "다른 화면"; o.MdiParent = this; o.StartPosition = FormStartPosition.Manual; o.SetBounds(0, 0, 860, 380); o.Show(); }
    if (mode.StartsWith("human") && mode != "humanstale") { timer.Interval = 300; timer.Start(); }
    find.Click += delegate {
      File.AppendAllText(source + ".find", "1");
      if (mode == "ignored") return;
      if (mode == "hang") System.Threading.Thread.Sleep(3000);
      if (mode == "slow") { timer.Interval = 700; timer.Start(); return; }
      grid.Rows = mode == "short" ? 29 : 30;
      if (mode == "alert") Say("오류", "모의 오류");
      if (mode == "changed") pick.Pick = 0;
    };
    timer.Tick += delegate { step++;
      // 사람은 도구가 시작된 것(잠금 파일)을 본 다음에 움직임
      if (mode.StartsWith("human") && !began) { step = 0; if (File.Exists(Path.Combine(Path.GetDirectoryName(source), "out", "실행중.lock"))) { began = true; timer.Interval = 5000; } return; }
      if (mode == "humanreopen" && step == 1) { ActiveMdiChild.Close(); open(); return; }
      if (mode.StartsWith("human") && grid.Rows == 30 && step > 1 || mode == "humanpartly" && grid.Rows == 90) { timer.Stop(); grid.Picked = true; if (mode == "humanpartly") grid.Skip = 2; return; }
      if (mode.StartsWith("human")) { if (mode != "humanpick" && mode != "humanpartly") timer.Stop(); if (mode != "humanitem") pick.Pick = 1; grid.Rows = mode == "humanpartly" ? 90 : 30; return; }
      grid.Rows = Math.Min(30, step * 10); if (step >= 3) timer.Stop(); };
    xlsx.Click += delegate {
      File.AppendAllText(source + ".xlsx", "1");
      if (mode == "nodialog") return;
      if (mode == "wrongdialog") { Say("다른 창", "다른 창"); return; }
      using (var d = new SaveFileDialog()) { d.Filter = "Excel|*.xlsx"; d.Title = "다른 이름으로 저장"; d.FileName = "재고";
        if (d.ShowDialog(this) != DialogResult.OK) return;
        if (mode == "flicker") { File.Copy(source, d.FileName); for (int i = 0; i < 4; i++) { var w = new Form(); w.Text = "잠깐 창"; w.Size = new Size(300, 90); w.Show(this); var until = DateTime.Now.AddMilliseconds(350); while (DateTime.Now < until) { Application.DoEvents(); System.Threading.Thread.Sleep(20); } w.Close(); } return; }
        if (mode.StartsWith("progress")) { var w = new Form(); w.Text = mode == "progressother" ? "다른 진행" : "모의 내보내기"; w.Size = new Size(300, 90); w.Show(this); w.Refresh(); File.WriteAllText(d.FileName, "x"); var until = DateTime.Now.AddSeconds(mode == "progressstuck" ? 15 : 3); while (DateTime.Now < until) { Application.DoEvents(); System.Threading.Thread.Sleep(50); } w.Close(); File.Copy(source, d.FileName, true); return; }
        File.Copy(source, d.FileName); if (mode == "requery") grid.Rows = 31; if (mode == "asks") Say("파일을 열까요?", "모의 알림"); }
    };
  }
}
"@
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Windows.Forms, System.Drawing, Accessibility
[System.Windows.Forms.Application]::EnableVisualStyles()
[System.Windows.Forms.Application]::Run((New-Object FakeMes $Mode, $Source))
