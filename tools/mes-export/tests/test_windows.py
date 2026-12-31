"""윈도우에서만 도는 시험. 가짜 창(fake_mes.ps1)을 띄워 실제 컨트롤 인식과 저장 창을 확인"""
import contextlib
import faulthandler
import io
import json
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
from fake import rows, write  # noqa: E402
from flow import Stop, run  # noqa: E402
from verify import BadFile  # noqa: E402

CONFIG = json.loads((HERE.parent / 'config.example.json').read_text(encoding='utf-8'))
CONFIG['after_export'] = [{'title': '모의 알림', 'text': '저장했습니다', 'button': 'OK'},
                          {'title': '모의 알림', 'text': '저장했습니다', 'button': '확인'}]
CONFIG['save_dialog']['timeout'] = 10
FAST = {'start': 4, 'query': 8, 'settle': 1, 'save': 12, 'file_settle': 1}


@unittest.skipUnless(sys.platform == 'win32', '윈도우에서만')
class Windows(unittest.TestCase):
    def setUp(self):
        faulthandler.dump_traceback_later(45)  # 멈춰 있으면 어디인지 남김
        self.addCleanup(faulthandler.cancel_dump_traceback_later)

    def open(self, mode, data=None):
        from pywinauto import Desktop
        t = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(t.cleanup)
        root = Path(t.name).resolve()
        self.dir, self.src = root / 'out', root / 'src.xlsx'
        self.dir.mkdir()
        write(self.src, data)
        p = subprocess.Popen(['powershell', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', str(HERE / 'fake_mes.ps1'), '-Mode', mode, '-Source', str(self.src)])
        self.addCleanup(lambda: (p.kill(), p.wait()))
        end = time.monotonic() + 40
        while not Desktop(backend='uia').windows(title_re='모의 (재고 조회|로그인)', process=p.pid, visible_only=True):
            self.assertLess(time.monotonic(), end, '가짜 창이 뜨지 않음')
            time.sleep(0.3)
        time.sleep(0.5)

    def go(self, **change):
        from windows_screen import WindowsScreen
        return run(WindowsScreen({**CONFIG, **change}), self.dir, timeouts=FAST, env={})

    def stops(self, mode, text, data=None, **change):
        self.open(mode, data)
        with self.assertRaises((Stop, BadFile)) as c:
            self.go(**change)
        self.assertIn(text, str(c.exception))
        self.assertFalse(list(self.dir.glob('현재고_*.xlsx')))
        self.assertFalse(Path(str(self.src) + '.danger').exists())

    def test_good(self):
        self.open('good')
        r = self.go()
        self.assertEqual((r['result'], r['lots']), ('성공', 30))
        self.assertEqual((self.dir / r['file']).read_bytes(), self.src.read_bytes())
        self.assertFalse(Path(str(self.src) + '.danger').exists())

    def test_good_without_alert(self):
        self.open('quiet')
        self.assertEqual(self.go()['lots'], 30)

    def test_look_hides_values(self):
        self.open('filtered')
        import mes_export
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            mes_export.look(CONFIG)
        self.assertIn('powershell.exe', out.getvalue().lower())
        self.assertIn('btnQuery', out.getvalue())
        self.assertNotIn('50000', out.getvalue())
        self.assertIn('lblLot', out.getvalue())
        self.assertNotIn('GCT', out.getvalue())
        self.assertNotIn('비밀값', out.getvalue())

    def test_look_without_install(self):
        self.open('filtered')
        r = subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(HERE.parent / 'look.ps1'), '-Process', 'powershell', '-Title', '모의 재고'],
                           capture_output=True, timeout=60)
        out = r.stdout.decode('utf-8', 'replace')
        print(out, r.stderr.decode('utf-8', 'replace')[:500])
        for word in ('btnQuery', '[조회]', 'btnExcel', 'rdoLot', 'lblRows', '총 #건', 'RadioButton'):
            self.assertIn(word, out)
        d = subprocess.run(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(HERE.parent / 'look.ps1'), '-Process', 'powershell', '-Title', '모의 재고',
                            '-Detail', 'txtPart,cboPlace,grid,rdoLot'], capture_output=True, timeout=60)
        detail = d.stdout.decode('utf-8', 'replace')
        print(detail, d.stderr.decode('utf-8', 'replace')[:800])
        self.assertIn('txtPart 비었음=False', detail)
        self.assertIn('--- grid', detail)
        out += detail
        for word in ('GCT', '50000', '비밀값'):
            self.assertNotIn(word, out)
        self.assertFalse(Path(str(self.src) + '.danger').exists())

    def test_item_mode(self):
        self.stops('itemmode', 'LOT별 조회')

    def test_filtered(self):
        self.stops('filtered', '품번 조건')

    def test_renamed_button(self):
        self.stops('renamed', '화면 구성이 설정과 다릅니다')

    def test_login(self):
        self.stops('login', '로그인')

    def test_other_program_with_same_title(self):
        self.stops('good', '다른 프로그램', process='mes.exe')

    def test_only_time_changes(self):
        self.stops('stamponly', '시작됐는지')

    def test_failed_query_leaves_old_rows(self):
        self.stops('failed', '제시간')

    def test_query_ignored(self):
        self.stops('ignored', '시작됐는지')

    def test_slow(self):
        self.stops('slow', '제시간')

    def test_alert(self):
        self.stops('alert', '알림창')

    def test_wrong_dialog(self):
        self.stops('wrongdialog', '다른 창')

    def test_bad_file(self):
        self.stops('good', '두 번 이상 나온 LOT', rows(29) + [rows(1)[0]])

    def test_two_windows(self):
        self.open('good')
        first = self.dir
        self.stops('good', '두 개 이상')
        self.assertFalse(list(first.glob('*.xlsx')))


if __name__ == '__main__':
    unittest.main()
