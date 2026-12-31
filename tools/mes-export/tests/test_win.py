"""설치 없는 도구(win/mes.ps1) 시험. 윈도우에서만. 현장과 같은 구조의 가짜 창(fake_mes2.ps1)을 씀"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

HERE = Path(__file__).parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
from fake import HEAD, NOW, rows, write  # noqa: E402
from verify import BadFile, verify  # noqa: E402

PS = ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File']
CONFIG = {**json.loads((HERE.parent / 'win' / 'config.example.json').read_text(encoding='utf-8')),
          'allowed_by_company': True, 't_query': 8, 't_dialog': 8, 't_save': 8, 'settle': 2}


def one(col, value):
    d = rows()
    d[4][HEAD.index(col)] = value
    return d


class Base(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(t.cleanup)
        self.root = Path(t.name).resolve()
        self.dir, self.src = self.root / 'out', self.root / 'src.xlsx'
        self.dir.mkdir()

    def mes(self, *a):
        r = subprocess.run(PS + [str(HERE.parent / 'win' / 'mes.ps1'), *map(str, a)], capture_output=True, stdin=subprocess.DEVNULL, timeout=60)
        out = r.stdout.decode('utf-8', 'replace')
        self.assertFalse(r.stderr, r.stderr.decode('utf-8', 'replace')[:1500])
        print('   |', ' / '.join(out.split('\n')).replace('\r', '')[:300])
        return r.returncode, out


class Files(Base):
    """파이썬 검사(verify.py)와 같은 판정을 내리는지"""

    def both(self, name, text, **kw):
        p = write(self.root / f'{name}.xlsx', **kw)
        try:
            verify(p)
            good = True
        except BadFile:
            good = False
        code, out = self.mes('check', p)
        self.assertEqual(code == 0, good, name)
        self.assertIn(text, out)

    def test_good_and_total(self):
        self.both('good', 'LOT 30개')
        self.both('nototal', 'LOT 30개', total=False)
        self.both('empty', '재고 줄이 없습니다', data=[])

    def test_bad_rows(self):
        self.both('dup', '두 번 이상 나온 LOT 1개', data=rows() + [rows()[0]])
        self.both('lot', 'LOT 번호 형식', data=one('LOT-NO', '123'))
        self.both('nolot', 'LOT 번호가 빈 줄', data=one('LOT-NO', ''))
        self.both('place', '창고가 빈 줄', data=one('창고명', ''))

    def test_bad_quantity(self):
        for i, v in enumerate((0, '백', '=A1', NOW)):
            if v is NOW:
                continue
            self.both(f'q{i}', '수량이', data=one('수량', v))

    def test_tail_and_columns(self):
        self.both('tail', '다른 값만', data=rows() + [[None] * 2 + ['시험 창고 0'] + [None] * 14])
        blank = rows()
        blank.insert(5, [None] * 17)
        self.both('blank', '모두 빈 줄', data=blank)
        i = HEAD.index('공정명')
        self.both('column', '공정명 칸이 없습니다', data=[r[:i] + r[i + 1:] for r in rows()], head=HEAD[:i] + HEAD[i + 1:], total=False)

    def test_broken(self):
        p = write(self.root / 'cut.xlsx')
        p.write_bytes(p.read_bytes()[:-500])
        self.assertIn('열 수 없습니다', self.mes('check', p)[1])
        p.write_bytes(b'')
        self.assertIn('비어', self.mes('check', p)[1])

    def test_compare(self):
        a = write(self.root / 'a.xlsx')
        self.assertEqual(self.mes('compare', a, write(self.root / 'b.xlsx', rows()[::-1]))[0], 0)
        code, out = self.mes('compare', a, write(self.root / 'c.xlsx', one('스캔설비명', 'X')[:29]))
        self.assertEqual(code, 1)
        self.assertIn('스캔설비명 다름 1개', out)
        self.assertIn('자동 파일에만 있는 LOT 1개', out)
        self.assertNotIn('GCT', out)


class Screen(Base):
    def open(self, mode, data=None):
        write(self.src, data)
        p = subprocess.Popen(['powershell', '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', str(HERE / 'fake_mes2.ps1'), '-Mode', mode, '-Source', str(self.src)])
        self.addCleanup(lambda: (p.kill(), p.wait()))
        from pywinauto import Desktop
        end = time.monotonic() + 25
        while not Desktop(backend='win32').windows(title='모의 업무 화면', process=p.pid, visible_only=True):
            self.assertLess(time.monotonic(), end, '가짜 창이 뜨지 않음')
            time.sleep(0.3)
        time.sleep(0.7)

    def go(self, what='run', ok='시작', **change):
        c = self.root / 'c.json'
        c.write_text(json.dumps({**CONFIG, 'folder': str(self.dir), **change}, ensure_ascii=False), encoding='utf-8')
        return self.mes(what, c, *(['-Ok', ok] if ok and what == 'run' else []))

    def pressed(self):
        return [len(Path(f'{self.src}.{k}').read_text()) if Path(f'{self.src}.{k}').exists() else 0 for k in ('find', 'xlsx', 'danger')]

    def log(self):
        return json.loads((self.dir / '실행기록.jsonl').read_text(encoding='utf-8').splitlines()[-1])

    def good(self, mode, find=1, **change):
        self.open(mode)
        code, out = self.go(**change)
        self.assertEqual(code, 0, out)
        self.assertEqual(self.pressed(), [find, 1, 0])
        r = self.log()
        self.assertEqual((r['result'], r['lots'], r['screen_rows']), ('성공', 30, 30))
        self.assertEqual((self.dir / r['file']).read_bytes(), self.src.read_bytes())
        self.assertEqual(sorted(os.listdir(self.dir)), sorted([r['file'], '실행기록.jsonl']))
        return r

    def stops(self, mode, text, pressed, data=None, **change):
        self.open(mode, data)
        code, out = self.go(**change)
        self.assertEqual(code, 1, out)
        self.assertTrue(any(x in out for x in ([text] if isinstance(text, str) else text)), out)
        self.assertEqual(self.pressed(), pressed)
        self.assertFalse(list(self.dir.glob('현재고_*')))
        self.assertFalse((self.dir / '실행중.lock').exists())

    def test_good(self):
        r = self.good('good')
        self.assertLessEqual(r['query_started'], r['query_finished'])
        self.assertNotIn('GCT', (self.dir / '실행기록.jsonl').read_text(encoding='utf-8'))
        self.stops_again()

    def stops_again(self):
        """끝난 화면에서 다시 하면 예전 줄이 있으므로 누르지 않음"""
        code, out = self.go()
        self.assertEqual(code, 1)
        self.assertIn('이미 줄이 있습니다', out)
        self.assertEqual(self.pressed(), [1, 1, 0])

    def test_rows_arrive_slowly(self):
        self.good('slow')

    def test_screen_hangs_while_querying(self):
        self.good('hang')

    def test_marks_reads_only_the_check_column(self):
        self.open('prefilled')
        out = self.go('marks', t_wait=3)[1]
        self.assertIn('9줄 표본: [선택안됨/0]x9', out)
        self.assertNotIn('비밀값', out)
        self.assertEqual(self.pressed(), [0, 0, 0])

    HUMAN = {'human_query': True, 't_wait': 30}

    def test_human_picks_and_tool_saves(self):
        r = self.good('human', find=0, **self.HUMAN)
        self.assertEqual(r['query_by'], '사람')
        self.assertLessEqual(r['query_started'], r['query_finished'])

    def test_icon_button(self):
        self.open('human')
        code, out = self.go('button', **self.HUMAN)
        self.assertEqual(code, 0, out)
        self.assertIn('아직 재고는 바뀌지 않았습니다', out)
        self.assertEqual(self.pressed(), [0, 1, 0])
        r = self.log()  # 관리자 화면이 읽는 기록
        self.assertEqual((r['result'], r['lots'], r['screen_rows']), ('성공', 30, 30))
        self.assertEqual(r['sha256'], hashlib.sha256((self.dir / r['file']).read_bytes()).hexdigest())
        self.assertRegex(r['file'], r'^현재고_\d{8}_\d{6}_\w{4}\.xlsx$')
        self.assertTrue(r['query_started'] <= r['query_finished'] <= r['file_saved'])

    def test_icon_button_failure(self):
        self.open('prefilled')
        code, out = self.go('button', human_query=True, t_wait=4)
        self.assertEqual(code, 1, out)
        self.assertIn('재고는 그대로입니다', out)
        self.assertEqual(self.pressed(), [0, 0, 0])
        self.assertEqual(self.log()['result'], '실패')

    PICK = {'human_query': True, 'check_column': '선택', 'check_on': '선택'}

    def test_human_waits_for_select_all(self):
        out = self.good('humanpick', find=0, t_wait=40, **self.PICK)
        self.assertEqual(out['screen_rows'], 30)

    def test_human_without_select_all(self):
        self.stops('human', '보지 못했습니다', [0, 0, 0], t_wait=20, **self.PICK)

    def test_human_one_row_not_selected(self):
        # 90줄 중 60줄 표본에 걸리지 않는 3번째 줄 하나만 빠짐. 누르기 직전 전체 확인에서 걸려야 함
        self.stops('humanpartly', '선택되지 않은 줄', [0, 0, 0], t_wait=25, **self.PICK)

    def test_human_reopens_old_screen(self):
        self.good('humanreopen', find=0, **self.HUMAN)

    def test_human_old_rows_are_not_used(self):
        self.stops('humanstale', '이미 줄이 있습니다', [0, 0, 0], human_query=True, t_wait=10)

    def test_human_item_mode(self):
        self.stops('humanitem', '보지 못했습니다', [0, 0, 0], human_query=True, t_wait=18)

    def test_ready_presses_nothing(self):
        self.open('good')
        self.assertEqual(self.go('ready')[0], 0)
        self.assertIn('시작하지 않았습니다', self.go(ok='')[1])
        self.assertIn('회사 허용', self.go(allowed_by_company=False)[1])
        self.assertEqual(self.pressed(), [0, 0, 0])

    def test_prefilled(self):
        self.stops('prefilled', '이미 줄이 있습니다', [0, 0, 0])

    def test_item_mode(self):
        self.stops('itemmode', 'LOT별', [0, 0, 0])

    def test_filtered(self):
        self.stops('filtered', '비어 있지 않습니다', [0, 0, 0])

    def test_dated(self):
        self.stops('dated', '체크', [0, 0, 0])

    def test_other_tab(self):
        self.stops('othertab', '맨 앞에', [0, 0, 0])

    def test_renamed(self):
        self.stops('renamed', '화면 구성', [0, 0, 0])

    def test_disabled(self):
        self.stops('disabled', '꺼져', [1, 0, 0])

    def test_ignored(self):
        self.stops('ignored', '결과가 나오지', [1, 0, 0])

    def test_alert(self):
        self.stops('alert', '예상하지 못한 창', [1, 0, 0])

    def test_changed(self):
        self.stops('changed', 'LOT별', [1, 0, 0])

    def test_wrong_dialog(self):
        self.stops('wrongdialog', '다른 창', [1, 1, 0])

    def test_no_dialog(self):
        self.stops('nodialog', '저장 창이 나오지', [1, 1, 0])

    def test_asks_after_saving(self):
        self.stops('asks', '예상하지 못한 창', [1, 1, 0])
        self.assertTrue(list(self.dir.glob('사용금지_*')) or list(self.dir.glob('검사전_*')))

    def test_progress_window_while_saving(self):
        self.good('progress', progress='모의 내보내기')

    def test_other_window_while_saving(self):
        self.stops('progressother', '예상하지 못한 창', [1, 1, 0], progress='모의 내보내기')
        self.assertIn('제목=다른 진행', self.log()['window'])

    def test_short_windows_after_saving(self):
        self.good('flicker')

    def test_progress_window_never_closes(self):
        self.stops('progressstuck', '제시간', [1, 1, 0], progress='모의 내보내기')

    def test_requery(self):
        self.stops('requery', '바뀌었습니다', [1, 1, 0])

    def test_rows_differ_from_file(self):
        self.stops('short', '29줄인데', [1, 1, 0])

    def test_wrong_program_and_dangerous_config(self):
        self.open('good')
        self.assertIn('찾지 못했습니다', self.go(process='other')[1])
        self.assertIn('알맞지 않습니다', self.go(export='BtnSave')[1])
        self.assertIn('전체 경로', self.go(folder='\\\\server\\x')[1])
        self.assertEqual(self.pressed(), [0, 0, 0])


if __name__ == '__main__':
    unittest.main()
