# 시험용 가짜 재고 조회 창. 실제 MES와 관계없음
param([string]$Mode = 'good', [string]$Source = '')
$code = @"
using System; using System.Drawing; using System.IO; using System.Windows.Forms;
public class FakeMes : Form {
  string mode, source; int n = 0;
  RadioButton lot, item; TextBox part; ComboBox place; Button query, excel, danger; Label rows, busy, stamp; DataGridView grid; Timer timer = new Timer();
  T Add<T>(T c, string id, string text, int x, int y, int w) where T : Control { c.Name = id; c.Text = text; c.SetBounds(x, y, w, 26); Controls.Add(c); return c; }
  public FakeMes(string m, string s) {
    mode = m; source = s; Text = mode == "login" ? "모의 로그인" : "모의 재고 조회"; ClientSize = new Size(760, 420); StartPosition = FormStartPosition.CenterScreen;
    lot = Add(new RadioButton(), "rdoLot", "LOT별", 10, 10, 80); item = Add(new RadioButton(), "rdoItem", "품목별", 100, 10, 80);
    if (mode == "itemmode") item.Checked = true; else lot.Checked = true;
    part = Add(new TextBox(), "txtPart", mode == "filtered" ? "50000" : "", 200, 10, 120);
    place = Add(new ComboBox(), "cboPlace", "", 340, 10, 120); place.DropDownStyle = ComboBoxStyle.DropDownList; place.Items.AddRange(new object[] { "전체", "시험 창고 0" }); place.SelectedIndex = 0;
    query = Add(new Button(), mode == "renamed" ? "btnOther" : "btnQuery", "조회", 480, 10, 80); excel = Add(new Button(), "btnExcel", "엑셀", 570, 10, 80);
    danger = Add(new Button(), "btnDelete", "삭제", 660, 10, 80);
    rows = Add(new Label(), "lblRows", "총 5건", 10, 45, 150); busy = Add(new Label(), "lblBusy", "조회 중입니다", 170, 45, 150); busy.Visible = false; stamp = Add(new Label(), "lblStamp", "A", 330, 45, 150);
    Add(new Label(), "lblLot", "선택 LOT 10000001GCT000001", 500, 45, 240);
    grid = new DataGridView(); grid.Name = "grid"; grid.SetBounds(10, 80, 740, 330); grid.Columns.Add("a", "PART-NO"); grid.Rows.Add("비밀값"); Controls.Add(grid);
    danger.Click += delegate { File.WriteAllText(source + ".danger", "x"); };
    query.Click += delegate { if (mode == "ignored") return; if (mode == "stamponly") { stamp.Text = "B"; return; } busy.Visible = true; rows.Text = ""; timer.Interval = mode == "slow" ? 60000 : 1200; timer.Start(); };
    timer.Tick += delegate { timer.Stop(); busy.Visible = false; if (mode == "failed") { rows.Text = "총 5건"; return; } stamp.Text = "B" + (++n); rows.Text = "총 30건"; if (mode == "alert") MessageBox.Show(this, "모의 오류", "모의 오류"); };
    excel.Click += delegate {
      using (var d = new SaveFileDialog()) { d.Filter = "Excel|*.xlsx"; d.Title = "다른 이름으로 저장";
        if (mode == "wrongdialog") { MessageBox.Show(this, "다른 창", "다른 창"); return; }
        if (d.ShowDialog(this) != DialogResult.OK) return;
        File.Copy(source, d.FileName); if (mode != "quiet") MessageBox.Show(this, "저장했습니다", "모의 알림"); } };
  }
}
"@
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
[System.Windows.Forms.Application]::Run((New-Object FakeMes $Mode, $Source))
