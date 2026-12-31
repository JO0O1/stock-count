"""MES 현재고 조회와 엑셀 저장 도구 (1차, 시험용).

  python mes_export.py check  <엑셀>      엑셀만 검사 (MES를 건드리지 않음)
  python mes_export.py compare <자동 엑셀> <수동 엑셀>   LOT별로 같은지 비교. 다른 개수만 보여 줌
  python mes_export.py look   <설정>      현재 창의 구성만 봄 (아무것도 누르지 않음)
  python mes_export.py run    <설정>      조회하고 저장. 실행할 때마다 사람이 확인해야 함
"""
import json
import sys
from pathlib import Path

from flow import Stop, run
from verify import BadFile, compare, verify

MANUAL = '수동으로 하려면 MES에서 LOT별, 전체 조건으로 조회한 뒤 엑셀로 저장해 관리자 화면에 올리세요.'


def load(path):
    try:
        return json.loads(Path(path).read_text(encoding='utf-8-sig'))
    except (OSError, ValueError):
        raise Stop('설정 파일을 읽을 수 없습니다.') from None


def look(config):
    """설정을 만들 때 쓰는 창 구성 목록. 표 안의 재고와 입력된 값, 글자 칸의 숫자와 영문(품번, LOT)은 보이지 않게 함"""
    import re
    from pywinauto import Desktop
    from windows_screen import process_name
    wins = Desktop(backend='uia').windows(title_re=config['window_title'], visible_only=True)
    if len(wins) != 1:
        raise Stop(f'창이 {len(wins)}개입니다. 하나만 열어 두세요.')
    print(f'프로그램(process) = {process_name(wins[0].process_id())!r}')
    show = {'Button', 'RadioButton', 'CheckBox', 'ComboBox', 'Edit', 'Text', 'Table', 'DataGrid', 'Window', 'TabItem'}
    hide = {'Edit', 'ComboBox', 'Table', 'DataGrid'}

    def walk(e, depth):
        i = e.element_info
        if i.control_type in show:
            name = '(값 가림)' if i.control_type in hide else (re.sub('[A-Za-z0-9]', '#', i.name or '') if i.control_type == 'Text' else i.name or '')[:40]
            print('  ' * depth + f'{i.control_type}  id={i.automation_id!r}  name={name!r}  켜짐={e.is_enabled()}')
        if i.control_type in ('Table', 'DataGrid', 'List', 'Tree', 'DataItem', 'ListItem', 'TreeItem', 'Custom'):
            return  # 표 안쪽은 실제 재고이므로 내려가지 않음
        for c in e.children():
            walk(c, depth + 1)
    walk(wins[0], 0)


def main(argv, ask=input):
    try:
        if len(argv) == 3 and argv[0] == 'compare':
            diff = compare(Path(argv[1]), Path(argv[2]))
            print('두 파일이 LOT별로 모두 같습니다.' if not diff else '다릅니다. ' + ', '.join(f'{k} {v}개' for k, v in diff.items()))
            return 1 if diff else 0
        if len(argv) != 2 or argv[0] not in ('check', 'look', 'run'):
            print(__doc__)
            return 2
        what, target = argv
        if what == 'check':
            r = verify(Path(target))
            print(f"정상입니다. LOT {r['lots']:,}개, 수량 합계 {r['quantity']:,}, 창고 {r['warehouses']}곳")
            return 0
        c = load(target)
        if what == 'look':
            look(c)
            return 0
        if c.get('allowed_by_company') is not True:
            raise Stop('회사 허용을 확인한 뒤 설정의 allowed_by_company를 true로 바꾸세요.')
        from windows_screen import WindowsScreen
        screen = WindowsScreen(c)
        print('MES에서 조회 버튼과 엑셀 버튼을 대신 누릅니다. 끝날 때까지 마우스와 키보드를 쓰지 마세요.')
        if ask('시작하려면 "시작"이라고 입력하세요: ').strip() != '시작':
            print('시작하지 않았습니다.')
            return 1
        r = run(screen, c['folder'], timeouts=c.get('timeouts'), warehouses=c.get('warehouses'), say=lambda s: print(' -', s))
        print(f"\n성공했습니다. LOT {r['lots']:,}개\n재고 기준 시각(조회 시작): {r['query_started']}\n파일 저장 시각: {r['file_saved']}\n파일: {r['file']}")
        print('이 파일을 관리자 화면에 직접 올리고, "MES에서 재고를 뽑은 시각"을 위의 재고 기준 시각으로 맞추세요.')
        return 0
    except (Stop, BadFile) as e:
        print(f'\n멈췄습니다. {e}\n이미 누른 단추가 MES에서 늦게 처리될 수 있습니다. MES 화면이 멈춘 뒤 확인하세요.\n{MANUAL}' if argv[0] == 'run' else f'\n멈췄습니다. {e}')
        return 1
    except KeyboardInterrupt:
        print(f'\n사람이 멈췄습니다. MES에 열린 창이 있는지 확인하세요.\n{MANUAL}')
        return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
