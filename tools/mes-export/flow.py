"""조회 → 완료 확인 → 엑셀 저장 → 검사. 화면을 누르는 일은 screen(어댑터)이 하고, 여기서는 순서와 중단만 맡음.

screen이 갖춰야 할 것
  attach()            창을 하나만 찾음. 없거나 둘 이상이거나 로그인 화면이면 Stop
  problems()          조회 조건이 기대와 다른 점 목록. 비어 있으면 정상. 조건을 바꾸지는 않음
  popup()             예상하지 못한 알림창이 있으면 제목, 없으면 None
  state()             {'busy': 조회 중인지, 'rows': 화면의 건수, 'stamp': 조회할 때마다 바뀌는 값 또는 None}
  query()             조회 버튼을 한 번 누름
  export(path)        엑셀 버튼을 누르고 저장 창에 path를 넣어 저장
  after_export()      저장 뒤에 나오는, 미리 정해 둔 알림만 닫음
"""
import hashlib
import json
import os
import secrets
import time
from datetime import datetime
from pathlib import Path

from verify import BadFile, verify

SYNCED = ('onedrive', 'dropbox', 'google drive', 'googledrive', '구글 드라이브', 'icloud', 'naver mybox', 'mybox')
PENDING = '검사전_'
FAILED = '사용금지_'


class Stop(Exception):
    """안전하게 멈춤. 사람이 확인해야 함"""


class Clock:
    now = staticmethod(datetime.now)
    tick = staticmethod(time.monotonic)
    sleep = staticmethod(time.sleep)


def check_folder(folder, env=None):
    """이 PC 안의, 외부와 동기화되지 않는 폴더인지"""
    raw = str(folder)
    if raw.startswith(('\\\\', '//')):
        raise Stop('저장 폴더가 네트워크 위치입니다. 이 PC 안의 폴더로 정하세요.')
    p = Path(folder).expanduser()
    if not p.is_absolute():
        raise Stop('저장 폴더는 전체 경로로 적으세요.')
    if not p.is_dir():
        raise Stop('저장 폴더가 없습니다. 회사에서 허용한 폴더를 먼저 만드세요.')
    p = p.resolve()
    env = os.environ if env is None else env
    roots = [Path(v).resolve() for k, v in env.items() if k.upper().startswith('ONEDRIVE') and v]
    if any(s in part.lower() for part in p.parts for s in SYNCED) or any(r == p or r in p.parents for r in roots):
        raise Stop('저장 폴더가 인터넷과 동기화되는 위치입니다. 다른 폴더로 정하세요.')
    return p


class Lock:
    """같은 폴더에서 두 번 실행되지 않게 함"""

    def __init__(self, folder):
        self.path = folder / '실행중.lock'

    def __enter__(self):
        try:
            os.close(os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
        except FileExistsError:
            raise Stop('이미 실행 중이거나 지난번에 비정상으로 끝났습니다. 다른 창이 없으면 "실행중.lock"을 지우고 다시 하세요.') from None

    def __exit__(self, *a):
        self.path.unlink(missing_ok=True)


def move_new(src, dst):
    """이미 있는 파일은 절대 덮어쓰지 않고 이름을 바꿈"""
    if dst.exists():
        raise Stop('같은 이름의 파일이 이미 있어 멈췄습니다.')
    if os.name == 'nt':
        os.rename(src, dst)  # 윈도우는 대상이 있으면 실패함
    else:
        os.link(src, dst)
        src.unlink()


def run(screen, folder, *, timeouts=None, warehouses=None, clock=Clock, env=None, say=lambda s: None):
    """성공하면 결과(dict). 실패하면 Stop 또는 BadFile. 어느 쪽이든 기록을 남김."""
    t = {'start': 10, 'query': 180, 'settle': 2, 'save': 120, 'file_settle': 2, **(timeouts or {})}
    folder = check_folder(folder, env)
    log = {'result': '실패', 'step': '준비', 'started': clock.now().isoformat(timespec='seconds')}
    pending = None

    def step(name):
        log['step'] = name
        say(name)

    def calm():
        w = screen.popup()
        if w:
            raise Stop('예상하지 못한 알림창이 있습니다. MES에서 직접 확인하세요.')

    def wait(cond, limit, fail, known=None):
        end = clock.tick() + limit
        while True:
            if known:
                known()  # 미리 정해 둔 알림만 닫고, 남은 창이 있으면 calm에서 멈춤
            calm()
            if cond():
                return
            if clock.tick() >= end:
                raise Stop(fail)
            clock.sleep(0.25)

    def conditions():
        bad = screen.problems()
        if bad:
            raise Stop('조회 조건이 다릅니다: ' + ', '.join(bad) + '. MES에서 직접 고친 뒤 다시 하세요.')

    with Lock(folder):
        try:
            step('MES 창 찾기')
            screen.attach()
            calm()
            step('조회 조건 확인')
            conditions()
            before = screen.state()
            if before['busy']:
                raise Stop('MES가 이미 조회 중입니다. 끝난 뒤 다시 하세요.')
            step('조회')
            log['query_started'] = clock.now().isoformat(timespec='seconds')
            screen.query()

            # "조회 중" 표시를 직접 본 뒤에만 다음으로 감. 조회 시각만 바뀐 것은 끝났다는 증거가 아니어서 인정하지 않음
            def began():
                return screen.state()['busy']
            wait(began, t['start'], '조회가 시작됐는지 확인하지 못했습니다.')
            step('조회 완료 기다리기')
            last = {'rows': None, 'since': None, 'stamp': None}

            def settled():
                s = screen.state()
                # 조회 시각 칸이 있는데 그대로면 조회가 실패해 예전 결과가 남은 것일 수 있음
                same = s['stamp'] is not None and s['stamp'] == before['stamp']
                if s['busy'] or s['rows'] is None or same:
                    last.update(rows=None, since=None)
                    return False
                if s['rows'] != last['rows'] or s['stamp'] != last['stamp']:
                    last.update(rows=s['rows'], since=clock.tick(), stamp=s['stamp'])
                    return False
                return clock.tick() - last['since'] >= t['settle']
            wait(settled, t['query'], '조회가 제시간에 끝나지 않았습니다.')
            log['query_finished'] = clock.now().isoformat(timespec='seconds')
            log['screen_rows'] = last['rows']
            if not last['rows']:
                raise Stop('조회 결과가 0건입니다.')
            conditions()  # 기다리는 동안 사람이 조건을 바꾸지 않았는지
            step('엑셀 저장')
            name = f"현재고_{clock.now():%Y%m%d_%H%M%S}_{secrets.token_hex(2)}.xlsx"
            path = folder / (PENDING + name)
            if path.exists() or (folder / name).exists():
                raise Stop('같은 이름의 파일이 이미 있어 멈췄습니다.')
            pending = path
            screen.export(path)
            step('저장 완료 기다리기')
            size = {'n': -1, 'since': None}

            def written():
                n = path.stat().st_size if path.exists() else -1
                if n != size['n']:
                    size.update(n=n, since=clock.tick())
                    return False
                if n <= 0 or clock.tick() - size['since'] < t['file_settle']:
                    return False
                try:
                    with open(path, 'r+b'):  # 다른 프로그램이 아직 쓰고 있으면 윈도우에서 열리지 않음
                        return True
                except OSError:
                    return False
            wait(written, t['save'], '엑셀 저장이 제시간에 끝나지 않았습니다.', screen.after_export)
            log['file_saved'] = clock.now().isoformat(timespec='seconds')
            screen.after_export()  # 파일이 다 써진 뒤에 늦게 나온 알림
            calm()
            now = screen.state()
            if now['busy'] or now['rows'] != last['rows'] or now['stamp'] != last['stamp']:
                raise Stop('저장하는 동안 MES 화면이 바뀌었습니다.')
            step('엑셀 검사')
            log.update(verify(path, last['rows'], warehouses))
            log['sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
            move_new(path, folder / name)
            pending = None
            log.update(result='성공', step='끝', file=name)
            return log
        except (Stop, BadFile) as e:
            log['reason'] = str(e)
            raise
        except Exception as e:
            log['reason'] = f'알 수 없는 오류 ({type(e).__name__})'  # 자세한 내용에는 경로나 화면 글자가 있을 수 있어 적지 않음
            raise Stop('알 수 없는 오류로 멈췄습니다. MES에서 직접 확인하세요.') from e
        finally:
            if pending is not None and pending.exists():
                # 검사를 통과하지 못한 파일은 지우지 않고, 실수로 올리지 않게 이름만 바꿈
                try:
                    move_new(pending, folder / (FAILED + pending.name[len(PENDING):]))
                    log['kept'] = FAILED + pending.name[len(PENDING):]
                except (Stop, OSError):
                    log['kept'] = pending.name
            log['finished'] = clock.now().isoformat(timespec='seconds')
            try:
                with open(folder / '실행기록.jsonl', 'a', encoding='utf-8') as f:
                    f.write(json.dumps(log, ensure_ascii=False) + '\n')
            except OSError:
                say('실행 기록을 남기지 못했습니다. 저장 폴더를 확인하세요.')  # 기록 실패가 원래 결과를 가리지 않게 함
