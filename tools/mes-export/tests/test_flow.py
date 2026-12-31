import json
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest import mock

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parent.parent)]
import mes_export  # noqa: E402
from fake import HEAD, NOW, FakeClock, FakeScreen, rows, write  # noqa: E402
from flow import Stop, check_folder, move_new, run  # noqa: E402
from schedule import due  # noqa: E402
from verify import BadFile, compare, verify  # noqa: E402
from windows_screen import check_config  # noqa: E402

EXAMPLE = json.loads((Path(__file__).parent.parent / 'config.example.json').read_text(encoding='utf-8'))


class Base(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.dir = Path(t.name).resolve()
        self.clock = FakeClock()

    def go(self, warehouses=None, timeouts=None, **kw):
        self.screen = FakeScreen(self.clock, **kw)
        return run(self.screen, self.dir, clock=self.clock, env={}, warehouses=warehouses, timeouts=timeouts)

    def files(self):
        return sorted(p.name for p in self.dir.glob('*.xlsx'))

    def log(self):
        return [json.loads(x) for x in (self.dir / '실행기록.jsonl').read_text(encoding='utf-8').splitlines()]

    def stops(self, text, pressed, **kw):
        with self.assertRaises((Stop, BadFile)) as c:
            self.go(**kw)
        self.assertIn(text, str(c.exception))
        self.assertEqual(self.screen.pressed, pressed)
        self.assertFalse([f for f in self.files() if f.startswith('현재고_')], '실패했는데 정상 이름의 파일이 있음')
        self.assertFalse((self.dir / '실행중.lock').exists())
        self.assertEqual(self.log()[-1]['result'], '실패')


class Good(Base):
    def test_query_save_verify(self):
        r = self.go()
        self.assertEqual((r['result'], r['lots'], r['warehouses'], r['screen_rows']), ('성공', 30, 3, 30))
        self.assertEqual(self.files(), [r['file']])
        self.assertEqual(self.screen.pressed, ['query', 'export'])

    def test_query_time_and_save_time_are_separate(self):
        r = self.go(query_time=60)
        self.assertEqual(r['query_started'], NOW.isoformat(timespec='seconds'))
        self.assertGreater(r['query_finished'], r['query_started'])
        self.assertGreater(r['file_saved'], r['query_finished'])

    def test_twice_makes_two_files(self):
        a, b = self.go(), self.go()
        self.assertNotEqual(a['file'], b['file'])
        self.assertEqual(len(self.files()), 2)

    def test_waits_until_rows_stop_changing(self):
        self.assertEqual(self.go(growing=True)['screen_rows'], 30)

    def test_waits_until_file_is_complete(self):
        self.assertEqual(self.go(growing_file=True)['lots'], 30)

    def test_log_has_no_stock_data(self):
        self.go()
        text = (self.dir / '실행기록.jsonl').read_text(encoding='utf-8')
        for word in ('50000-AA000', 'GCT0', '시험 품목', '시험 창고', '시험설비', str(self.dir)):
            self.assertNotIn(word, text)


class Screens(Base):
    def test_no_window(self):
        self.stops('찾지 못', [], attach=Stop('MES 창을 찾지 못했습니다.'))

    def test_wrong_conditions_press_nothing(self):
        self.stops('LOT별 조회', [], problems=['LOT별 조회'])

    def test_conditions_changed_while_waiting(self):
        self.stops('창고 전체', ['query'], problems_later=['창고 전체'])

    def test_popup_first(self):
        self.stops('알림창', [], popup='모의 알림')

    def test_popup_after_query(self):
        self.stops('알림창', ['query'], popup_after='query')

    def test_popup_after_export(self):
        self.stops('알림창', ['query', 'export'], popup_after='export')

    def test_already_querying(self):
        self.stops('이미 조회 중', [], busy_first=True)

    def test_query_ignored_does_not_save_old_screen(self):
        self.stops('시작됐는지', ['query'], ignored=True)

    def test_time_change_alone_is_not_finished(self):
        self.stops('시작됐는지', ['query'], stamp_only=True)

    def test_failed_query_does_not_save_old_rows(self):
        self.stops('제시간', ['query'], query_failed=True)

    def test_query_timeout(self):
        self.stops('제시간', ['query'], query_time=9999)

    def test_zero_rows(self):
        self.stops('0건', ['query'], screen_rows=0)

    def test_save_timeout(self):
        self.stops('저장이 제시간', ['query', 'export'], nosave=True)

    def test_screen_requeried_while_saving(self):
        self.stops('바뀌었습니다', ['query', 'export'], requery=True)

    def test_popup_right_after_file_is_written(self):
        self.stops('알림창', ['query', 'export'], late_popup=9)

    def test_log_failure_does_not_hide_result(self):
        (self.dir / '실행기록.jsonl').mkdir()
        self.assertEqual(self.go()['result'], '성공')

    def test_unknown_error_hides_details(self):
        self.stops('알 수 없는 오류', [], attach=RuntimeError('비밀 경로'))
        self.assertNotIn('비밀', (self.dir / '실행기록.jsonl').read_text(encoding='utf-8'))

    def test_rejected_file_is_kept_under_another_name(self):
        self.stops('30건인데 파일에는 29건', ['query', 'export'], writer=lambda p: write(p, rows(29)))
        self.assertTrue(self.files()[0].startswith('사용금지_'))
        self.assertEqual(len(self.files()), 1)

    def test_missing_warehouse(self):
        self.stops('창고 1곳', ['query', 'export'], warehouses=['시험 창고 0', '없는 창고'])


class Files(Base):
    def bad(self, text, **kw):
        with self.assertRaises(BadFile) as c:
            verify(write(self.dir / 'a.xlsx', **kw))
        self.assertIn(text, str(c.exception))

    def tail(self, **cells):
        return rows() + [[cells.get(h) for h in HEAD]]

    def test_row_without_part_and_lot(self):
        self.bad('다른 값만 있는 줄', data=self.tail(수량=5, 창고명='시험 창고 0'))
        self.bad('다른 값만 있는 줄', data=self.tail(창고명='시험 창고 0'))
        self.bad('합계가 맞지 않는', data=self.tail(수량=5), total=False)
        self.bad('합계가 맞지 않는', data=self.tail(수량='=A1'), total=False)
        self.bad('합계가 맞지 않는', data=self.tail(수량=NOW), total=False)
        self.bad('합계가 맞지 않는', data=self.tail(수량=True), total=False)
        good = sum(r[HEAD.index('수량')] for r in rows())
        self.assertEqual(verify(write(self.dir / 'b.xlsx', self.tail(수량=good), total=False))['lots'], 30)

    def test_config_needs_busy_and_process(self):
        for k in ('busy', 'process'):
            with self.assertRaises(Stop):
                check_config({x: v for x, v in EXAMPLE.items() if x != k})

    def one(self, col, value):
        d = rows()
        d[4][HEAD.index(col)] = value
        return d

    def test_good(self):
        self.assertEqual(verify(write(self.dir / 'a.xlsx'))['lots'], 30)

    def test_no_total_row(self):
        self.assertEqual(verify(write(self.dir / 'a.xlsx', total=False))['lots'], 30)

    def test_empty_file(self):
        p = self.dir / 'a.xlsx'
        p.write_bytes(b'')
        with self.assertRaisesRegex(BadFile, '비어'):
            verify(p)

    def test_cut_file(self):
        p = write(self.dir / 'a.xlsx')
        p.write_bytes(p.read_bytes()[:-500])
        with self.assertRaisesRegex(BadFile, '열 수 없습니다'):
            verify(p)

    def test_headers_only(self):
        self.bad('재고 줄이 없습니다', data=[])

    def test_each_missing_column(self):
        for name in ('PART-NO', '품명', 'LOT-NO', '수량', '공정명', '창고명', '스캔설비명'):
            i = HEAD.index(name)
            with self.subTest(name):
                self.bad(name, data=[r[:i] + r[i + 1:] for r in rows()], head=HEAD[:i] + HEAD[i + 1:], total=False)

    def test_item_mode_file(self):
        self.bad('LOT 번호가 빈 줄', data=self.one('LOT-NO', ''))

    def test_duplicate_lot(self):
        self.bad('두 번 이상 나온 LOT 1개', data=rows() + [rows()[0]])

    def test_bad_quantity(self):
        for v in ('백', 0, -5, None, True):
            with self.subTest(v):
                self.bad('수량', data=self.one('수량', v))

    def test_bad_lot_format(self):
        self.bad('형식', data=self.one('LOT-NO', '123'))

    def test_compare(self):
        a = write(self.dir / 'a.xlsx')
        self.assertEqual(compare(a, write(self.dir / 'b.xlsx', rows()[::-1])), {})  # 순서만 다른 것은 같음
        self.assertEqual(compare(a, write(self.dir / 'b.xlsx', rows(29))), {'자동 파일에만 있는 LOT': 1})
        self.assertEqual(compare(write(self.dir / 'c.xlsx', rows(28)), a), {'수동 파일에만 있는 LOT': 2})
        for col, v in (('PART-NO', 'X'), ('품명', 'X'), ('수량', 7), ('공정명', 'X'), ('창고명', 'X'), ('스캔설비명', 'X')):
            with self.subTest(col):
                self.assertEqual(compare(a, write(self.dir / 'b.xlsx', self.one(col, v))), {col + ' 다름': 1})
        with self.assertRaises(BadFile):
            compare(a, write(self.dir / 'b.xlsx', rows() + [rows()[0]]))

    def test_compare_command_hides_stock(self):
        a, b = write(self.dir / 'a.xlsx'), write(self.dir / 'b.xlsx', self.one('수량', 7))
        with mock.patch('builtins.print') as out:
            self.assertEqual(mes_export.main(['compare', str(a), str(a)]), 0)
            self.assertEqual(mes_export.main(['compare', str(a), str(b)]), 1)
        self.assertIn('수량 다름 1개', str(out.call_args_list))
        self.assertNotIn('GCT', str(out.call_args_list))

    def test_blank_line_in_the_middle(self):
        d = rows()
        d.insert(5, [None] * 17)
        self.bad('모두 빈 줄', data=d)


class Folder(Base):
    def test_synced_folders(self):
        for name in ('OneDrive - 시험', 'Dropbox', 'Google Drive'):
            p = self.dir / name
            p.mkdir()
            with self.subTest(name), self.assertRaisesRegex(Stop, '동기화'):
                check_folder(p, {})

    def test_onedrive_by_environment(self):
        (self.dir / 'x' / 'y').mkdir(parents=True)
        with self.assertRaisesRegex(Stop, '동기화'):
            check_folder(self.dir / 'x' / 'y', {'OneDriveCommercial': str(self.dir / 'x')})

    def test_network_relative_missing(self):
        for p in ('\\\\server\\share', '//server/share', 'a/b', str(self.dir / 'none')):
            with self.subTest(p), self.assertRaises(Stop):
                check_folder(p, {})

    def test_never_overwrites(self):
        a, b = self.dir / 'a', self.dir / 'b'
        a.write_text('new')
        b.write_text('old')
        with self.assertRaises(Stop):
            move_new(a, b)
        self.assertEqual(b.read_text(), 'old')

    def test_second_run_is_blocked(self):
        (self.dir / '실행중.lock').touch()
        with self.assertRaisesRegex(Stop, '이미 실행 중'):
            self.go()
        self.assertEqual(self.screen.pressed, [])
        self.assertTrue((self.dir / '실행중.lock').exists())


class Config(Base):
    def test_example_is_valid_but_not_allowed(self):
        check_config(EXAMPLE)
        p = self.dir / 'c.json'
        p.write_text(json.dumps(EXAMPLE), encoding='utf-8')
        with mock.patch('builtins.print') as out:
            self.assertEqual(mes_export.main(['run', str(p)], ask=lambda s: self.fail('물어보기 전에 멈춰야 함')), 1)
        self.assertIn('회사 허용', str(out.call_args_list))

    def test_must_type_start(self):
        p = self.dir / 'c.json'
        p.write_text(json.dumps({**EXAMPLE, 'allowed_by_company': True}), encoding='utf-8')
        with mock.patch('builtins.print'), mock.patch('mes_export.run') as go:
            self.assertEqual(mes_export.main(['run', str(p)], ask=lambda s: ''), 1)
        go.assert_not_called()

    def test_writing_buttons_are_refused(self):
        for k in ('query', 'export'):
            for name in ('저장', '삭제', '재고 등록', '확정', ''):
                with self.subTest(k + name), self.assertRaises(Stop):
                    check_config({**EXAMPLE, k: {**EXAMPLE[k], 'name': name}})
        check_config({**EXAMPLE, 'export': {**EXAMPLE['export'], 'name': '엑셀 저장'}})

    def test_needs_lot_mode_and_start_signal(self):
        with self.assertRaises(Stop):
            check_config({**EXAMPLE, 'conditions': EXAMPLE['conditions'][1:]})
        with self.assertRaises(Stop):
            check_config({k: v for k, v in EXAMPLE.items() if k not in ('busy', 'stamp')})


class Schedule(unittest.TestCase):
    T = ['15:00', '17:00']

    def at(self, h, m, done=()):
        return due(datetime(2026, 1, 5, h, m), self.T, set(done))

    def test_times(self):
        d = '2026-01-05'
        self.assertEqual(self.at(14, 59), (None, []))
        self.assertEqual(self.at(15, 0), ((d, '15:00'), []))
        self.assertEqual(self.at(15, 5, [(d, '15:00')]), (None, []))
        self.assertEqual(self.at(15, 30), (None, [(d, '15:00')]))
        self.assertEqual(self.at(17, 3, [(d, '15:00')]), ((d, '17:00'), []))
        self.assertEqual(self.at(23, 0), (None, [(d, '15:00'), (d, '17:00')]))


if __name__ == '__main__':
    unittest.main()
