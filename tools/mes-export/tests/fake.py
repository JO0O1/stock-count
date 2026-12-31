"""가짜 재고 엑셀과 가짜 화면. 실제 회사 자료는 쓰지 않음"""
from datetime import datetime, timedelta

from openpyxl import Workbook

HEAD = ['선택', '창고코드', '창고명', 'PART-NO', '품명', 'SPEC', '공정코드', '공정명', '매입처코드', '매입처명',
        '입고일', '보수필요', '설비명', '설비코드', 'LOT-NO', '수량', '스캔설비명']
NOW = datetime(2026, 1, 5, 15, 0, 0)


def rows(n=30):
    out = []
    for i in range(n):
        out.append(['', f'W{i % 3}', f'시험 창고 {i % 3}', f'{50000 + i // 3}-AA000', f'시험 품목 {i // 3}', '', '100', '시험공정', '', '',
                    NOW, '', '', '', f'100000{i // 3:02d}GCT{i + 1:06d}', 100 + i % 5, '시험설비 A' if i % 10 == 0 else ''])
    return out


def write(path, data=None, head=None, total=True):
    data = rows() if data is None else data
    wb = Workbook()
    ws = wb.active
    ws.append(HEAD if head is None else head)
    for r in data:
        ws.append(r)
    if total:
        ws.append([None] * 15 + [f'=SUBTOTAL(9,P2:P{len(data) + 1})', None])
    wb.save(path)
    return path


class FakeClock:
    """기다리는 시간을 실제로 쓰지 않는 시계"""

    def __init__(self):
        self.t = 0.0

    def now(self):
        return NOW + timedelta(seconds=self.t)

    def tick(self):
        return self.t

    def sleep(self, s):
        self.t += s


class FakeScreen:
    """정상 동작을 하는 가짜 화면. 시험마다 한 부분만 바꿔 문제 상황을 만듦"""

    def __init__(self, clock, **kw):
        self.clock, self.o = clock, kw
        self.asked = self.saved = None
        self.pressed = []
        self.path = None
        self.late = False
        self.calls = 0

    def attach(self):
        if self.o.get('attach'):
            raise self.o['attach']

    def problems(self):
        bad = self.o.get('problems', [])
        if self.asked is not None:
            bad = bad or self.o.get('problems_later', [])
        return bad

    def popup(self):
        at = self.o.get('popup_after')
        if at and at in self.pressed:
            return '모의 알림'
        if self.late:
            return '모의 오류'
        return self.o.get('popup')

    def state(self):
        o = self.o
        if self.asked is None:
            return {'busy': o.get('busy_first', False), 'rows': 5, 'stamp': 'A'}
        dt = self.clock.tick() - self.asked
        if o.get('ignored'):
            return {'busy': False, 'rows': 5, 'stamp': 'A'}
        if o.get('stamp_only'):  # 조회 시각만 먼저 바뀌고 예전 건수가 남은 화면
            return {'busy': False, 'rows': 5, 'stamp': 'B'}
        if o.get('query_failed') and dt >= 3:  # 조회 중 표시는 꺼졌는데 예전 결과가 그대로인 화면
            return {'busy': False, 'rows': 5, 'stamp': 'A'}
        if dt < o.get('query_time', 3):
            return {'busy': True, 'rows': None, 'stamp': 'A'}
        n = o.get('screen_rows', 30)
        if o.get('growing'):
            n = min(n, 10 + int((dt - 3) // 1) * 10)
        if o.get('requery') and self.saved is not None:
            return {'busy': False, 'rows': n, 'stamp': 'C'}
        return {'busy': False, 'rows': n, 'stamp': 'B'}

    def query(self):
        self.pressed.append('query')
        self.asked = self.clock.tick()

    def export(self, path):
        self.pressed.append('export')
        self.saved, self.path = self.clock.tick(), path
        if not self.o.get('nosave'):
            (self.o.get('writer') or write)(path)

    def after_export(self):
        # 파일을 다 확인한 뒤(2초 넘게 지난 뒤)에야 나오는 알림
        self.calls += 1
        self.late = bool(self.o.get('late_popup')) and self.clock.tick() - self.saved >= 2 and self.calls > self.o['late_popup']
        if self.o.get('growing_file') and self.clock.tick() - self.saved < 5:
            with open(self.path, 'ab') as f:
                f.write(b'x')
        elif self.o.get('growing_file'):
            write(self.path)
            self.o['growing_file'] = False
