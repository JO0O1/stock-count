"""윈도우 화면 읽기와 누르기 (pywinauto, UI Automation).

안전 규칙
- 좌표로 누르지 않음. 설정에 적은 컨트롤을 정확히 하나 찾았을 때만, 그 컨트롤의 누르기 기능으로 누름
- 누르는 것은 조회, 엑셀, 저장 창의 저장, 미리 정한 알림 단추뿐
- 조회 조건은 읽기만 하고 바꾸지 않음. 로그인하지 않음
"""
import re
import threading
import time

from flow import Stop

FORBIDDEN = ('등록', '삭제', '수정', '확정', '저장', '취소', '전송', '승인', '병합', '분할', '발행')  # 조회·엑셀 단추 이름에 있으면 안 되는 말
KINDS = {'text': 'Text', 'edit': 'Edit', 'combo': 'ComboBox', 'radio': 'RadioButton', 'check': 'CheckBox', 'button': 'Button'}


def check_config(c):
    """설정이 빠졌거나 위험하면 Stop"""
    for k in ('folder', 'window_title', 'process', 'query', 'export', 'rows', 'conditions', 'save_dialog'):
        if not c.get(k):
            raise Stop(f'설정에 {k} 칸이 없습니다.')
    if not c.get('busy'):
        raise Stop('설정에 조회 중인지 알 수 있는 칸(busy)이 필요합니다. 조회 시각(stamp)만으로는 끝난 것을 알 수 없습니다.')
    for k in ('query', 'export'):
        name = c[k].get('name', '')
        if not name:
            raise Stop(f'설정의 {k}에 단추 이름이 필요합니다.')
        word = name.replace('엑셀 저장', '').replace('엑셀저장', '') if k == 'export' else name
        if any(w in word for w in FORBIDDEN):
            raise Stop(f'설정의 {k} 단추 이름이 조회나 엑셀 내보내기가 아닙니다.')
    if not any(x.get('must_be_lot_mode') for x in c['conditions']):
        raise Stop('설정에 LOT별 조회를 확인하는 조건이 없습니다.')
    return c


def process_name(pid):
    """창을 띄운 프로그램의 파일 이름. 경로는 돌려주지 않음"""
    import ctypes
    from ctypes import wintypes
    k = ctypes.WinDLL('kernel32', use_last_error=True)
    k.OpenProcess.restype = wintypes.HANDLE
    k.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    k.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
    k.CloseHandle.argtypes = [wintypes.HANDLE]
    h = k.OpenProcess(0x1000, False, pid)  # 이름만 볼 수 있는 가장 낮은 권한
    if not h:
        raise Stop('창을 띄운 프로그램을 확인하지 못했습니다.')
    try:
        buf = ctypes.create_unicode_buffer(32768)
        n = wintypes.DWORD(len(buf))
        if not k.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n)):
            raise Stop('창을 띄운 프로그램을 확인하지 못했습니다.')
        return buf.value.rsplit('\\', 1)[-1]
    finally:
        k.CloseHandle(h)


class WindowsScreen:
    def __init__(self, config):
        self.c = check_config(config)
        self.win = None
        self.late = None  # 1초 안에 돌아오지 않은 누르기

    # ---------- 찾기
    def attach(self):
        from pywinauto import Desktop
        self.desktop = Desktop(backend='uia')
        login = self.c.get('login_title')
        if login and self.desktop.windows(title_re=login, visible_only=True):
            raise Stop('로그인 화면입니다. 직접 로그인한 뒤 다시 하세요.')
        found = self.desktop.windows(title_re=self.c['window_title'], visible_only=True)
        if len(found) != 1:
            raise Stop('MES 현재고 창을 찾지 못했습니다.' if not found else 'MES 현재고 창이 두 개 이상입니다. 하나만 남기세요.')
        self.win = found[0]
        self.pid = self.win.process_id()
        if process_name(self.pid).lower() != self.c['process'].lower():
            raise Stop('제목은 같지만 MES가 아닌 다른 프로그램의 창입니다.')
        self.handle = self.win.handle
        for k in ('query', 'export', 'rows'):
            self._one(self.c[k])

    def _match(self, root, spec):
        out = []
        for e in root.descendants(control_type=KINDS[spec['kind']]):
            i = e.element_info
            if 'id' in spec and i.automation_id != spec['id']:
                continue
            if 'name' in spec and (i.name or '').strip() != spec['name']:
                continue
            out.append(e)
        return out

    def _one(self, spec, root=None):
        found = self._match(root or self.win, spec)
        if len(found) != 1:
            raise Stop('화면 구성이 설정과 다릅니다 (' + spec.get('label', spec.get('name', spec.get('id', '칸'))) + f' {len(found)}개).')
        return found[0]

    def _value(self, spec):
        e = self._one(spec)
        k = spec['kind']
        if k == 'radio':
            return bool(e.is_selected())
        if k == 'check':
            return e.get_toggle_state() == 1
        if k == 'combo':
            return (e.selected_text() or '').strip()
        if k == 'edit':
            return (e.get_value() or '').strip()
        return (e.element_info.name or '').strip()

    # ---------- 읽기
    def problems(self):
        out = []
        for spec in self.c['conditions']:
            want = spec['expect']
            got = self._value(spec)
            if got not in (want if isinstance(want, list) else [want]):
                out.append(spec['label'])
        return out

    def _others(self):
        """같은 프로그램의 다른 창 (알림, 저장 창)의 핸들. 창이 떠 있는 동안에도 막히지 않게 윈도우 기본 기능으로 찾음"""
        import win32con
        import win32gui
        import win32process
        out = []

        def each(h, _):
            if h == self.handle or not win32gui.IsWindowVisible(h) or win32process.GetWindowThreadProcessId(h)[1] != self.pid:
                return
            tool = win32gui.GetWindowLong(h, win32con.GWL_EXSTYLE) & (win32con.WS_EX_TOOLWINDOW | win32con.WS_EX_NOACTIVATE)
            if win32gui.GetWindowText(h) or not tool:  # 말풍선, 펼친 목록 같은 보조 창은 뺌
                out.append(h)
        win32gui.EnumWindows(each, None)
        return out

    @staticmethod
    def _title(h):
        import win32gui
        return win32gui.GetWindowText(h)

    def _wrap(self, h):
        return self.desktop.window(handle=h).wrapper_object()

    def popup(self):
        w = self._others()
        return (self._title(w[0]) or '이름 없는 창') if w else None

    def state(self):
        c = self.c
        m = re.search(c['rows']['pattern'], self._value(c['rows']))
        busy = False
        if c.get('busy'):
            # 조회 중에만 나타나는 글자나, 조회 중에는 눌리지 않는 단추로 판단
            b = self._match(self.win, c['busy'])
            busy = any(e.is_visible() for e in b) if c['busy'].get('when', 'visible') == 'visible' else not (b and b[0].is_enabled())
        return {'busy': busy, 'rows': int(m.group(1).replace(',', '')) if m else None,
                'stamp': self._value(c['stamp']) if c.get('stamp') else None}

    # ---------- 누르기
    def _press(self, e):
        """단추를 한 번 누름. 좌표를 쓰지 않음.

        일반 단추에는 윈도우의 클릭 신호를 보내고 기다리지 않음. UIA의 Invoke는 단추가 연 창이 닫힐 때까지
        돌아오지 않고 그동안 화면도 읽을 수 없어서, 일반 단추가 아닐 때만 따로 실행함."""
        if not e.is_enabled():
            raise Stop('눌러야 할 단추가 꺼져 있습니다.')
        if e.handle and 'BUTTON' in (e.element_info.class_name or '').upper():
            import win32con
            import win32gui
            win32gui.PostMessage(e.handle, win32con.BM_CLICK, 0, 0)
            return
        failed = []

        def go():
            try:
                e.iface_invoke.Invoke()
            except Exception as x:
                failed.append(x)
        t = threading.Thread(target=go, daemon=True)
        t.start()
        t.join(1)
        self.late = t if t.is_alive() else None
        if failed:
            raise Stop('단추를 안전하게 누를 수 없는 화면입니다. 수동으로 하세요.') from failed[0]

    def query(self):
        self._press(self._one(self.c['query']))

    def export(self, path):
        if self.late and self.late.is_alive():
            raise Stop('앞에서 누른 조회 단추가 아직 처리 중입니다. MES가 멈춘 뒤 직접 확인하세요.')
        d = self.c['save_dialog']
        self._press(self._one(self.c['export']))
        end = time.monotonic() + d.get('timeout', 15)
        while True:
            w = self._others()
            if len(w) == 1 and re.fullmatch(d['title'], self._title(w[0])):
                break
            if w:
                raise Stop('저장 창이 아닌 다른 창이 나왔습니다.')
            if time.monotonic() > end:
                raise Stop('저장 창이 나오지 않았습니다.')
            time.sleep(0.2)
        dlg = self._wrap(w[0])
        edit = self._one({'kind': 'edit', 'label': '파일 이름 칸', 'id': d.get('name_id', '1001')}, dlg)
        edit.set_edit_text(str(path))
        if edit.get_value() != str(path):
            raise Stop('저장할 파일 이름이 제대로 들어가지 않았습니다.')
        self._press(self._one({'kind': 'button', 'label': '저장 단추', 'id': d.get('save_id', '1')}, dlg))
        end = time.monotonic() + d.get('timeout', 15)
        while w[0] in (now := self._others()):
            # 덮어쓰기 확인 같은 창이 더 나오면 누르지 않고 멈춤
            if len(now) > 1 or time.monotonic() > end:
                raise Stop('저장 창이 닫히지 않았습니다. 화면을 직접 확인하세요.')
            time.sleep(0.2)

    def after_export(self):
        for h in self._others():
            title = self._title(h)
            if not any(re.fullmatch(x['title'], title) for x in self.c.get('after_export', [])):
                continue
            w = self._wrap(h)
            for rule in self.c.get('after_export', []):
                text = ' '.join((e.element_info.name or '') for e in w.descendants(control_type='Text'))
                if re.fullmatch(rule['title'], title) and rule['text'] in text:
                    self._press(self._one({'kind': 'button', 'name': rule['button']}, w))
                    end = time.monotonic() + 3
                    while h in self._others() and time.monotonic() < end:  # 늦게 닫히는 알림을 문제로 보지 않게
                        time.sleep(0.1)
                    break
