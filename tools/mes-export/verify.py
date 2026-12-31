"""내보낸 현재고 엑셀 검사. 웹앱의 읽는 기준(app.js parse)에 맞추되, 웹앱이 조용히 넘기는 문제도 실패로 봄."""
import re
import zipfile
from collections import Counter

from openpyxl import load_workbook

REQUIRED = ['PART-NO', '품명', 'LOT-NO', '수량', '공정명', '창고명', '스캔설비명']  # app.js 필수 칸. 입고일은 없어도 됨
LOT = re.compile(r'^[A-Z]?\d{8}[A-Z0-9]{3}\d{6}$')
MAX_BYTES = 50 * 1024 * 1024
MAX_UNZIPPED = 500 * 1024 * 1024


class BadFile(Exception):
    """엑셀이 재고 파일로 쓸 수 없음"""


def _text(v):
    return '' if v is None else str(v).strip()


def verify(path, expect_rows=None, warehouses=None):
    """검사를 통과하면 요약(dict), 아니면 BadFile. 요약에는 품번, LOT 같은 자료를 넣지 않고 개수만 넣음."""
    size = path.stat().st_size
    if size == 0:
        raise BadFile('파일이 비어 있습니다.')
    if size > MAX_BYTES:
        raise BadFile('파일이 너무 큽니다. 현재고 파일인지 확인하세요.')
    try:
        with zipfile.ZipFile(path) as z:
            if sum(i.file_size for i in z.infolist()) > MAX_UNZIPPED or z.testzip():
                raise BadFile('엑셀 파일이 손상됐습니다.')
        wb = load_workbook(path, data_only=False)
    except BadFile:
        raise
    except Exception as e:
        raise BadFile('엑셀 파일을 열 수 없습니다. 저장이 끝나지 않았거나 형식이 다릅니다.') from e
    try:
        return _check(wb, expect_rows, warehouses)
    finally:
        wb.close()


def compare(a, b):
    """자동 저장(a)과 수동 저장(b)을 LOT별로 비교. 다른 개수만 돌려주고 품번, LOT은 넣지 않음. 빈 dict면 모두 같음"""
    x, y = _by_lot(a), _by_lot(b)
    out = Counter()
    for lot in x.keys() | y.keys():
        if lot not in y:
            out['자동 파일에만 있는 LOT'] += 1
        elif lot not in x:
            out['수동 파일에만 있는 LOT'] += 1
        else:
            for name in x[lot]:
                if x[lot][name] != y[lot][name]:
                    out[name + ' 다름'] += 1
    return dict(out)


def _by_lot(path):
    """verify를 통과한 파일만 씀. 같은 LOT이 두 번 나오면 비교가 틀어지기 때문"""
    verify(path)
    wb = load_workbook(path, data_only=False)
    try:
        rows = [list(r) for r in wb.worksheets[0].iter_rows(values_only=True)]
    finally:
        wb.close()
    head = next(i for i, r in enumerate(rows) if any(_text(c) == 'LOT-NO' for c in r))
    names = [_text(c) for c in rows[head]]
    ix = {n: names.index(n) for n in REQUIRED + [n for n in ('입고일',) if n in names]}
    out = {}
    for r in rows[head + 1:]:
        lot = _text(r[ix['LOT-NO']]).upper()
        if lot:
            out[lot] = {n: float(r[i]) if n == '수량' else _text(r[i]) for n, i in ix.items() if n != 'LOT-NO'}
    return out


def _check(wb, expect_rows, warehouses):
    rows = [list(r) for r in wb.worksheets[0].iter_rows(values_only=True)]
    head = next((i for i, r in enumerate(rows) if any(_text(c) == 'LOT-NO' for c in r)), None)
    if head is None:
        raise BadFile('LOT-NO 칸이 없습니다. LOT별 조회가 아니거나 다른 파일입니다.')
    names = [_text(c) for c in rows[head]]
    miss = [n for n in REQUIRED if n not in names]
    if miss:
        raise BadFile(', '.join(miss) + ' 칸이 없습니다.')
    twice = [n for n in REQUIRED if names.count(n) > 1]
    if twice:
        raise BadFile(', '.join(twice) + ' 칸이 두 개 이상입니다.')
    ix = {n: names.index(n) for n in REQUIRED}
    lots, places, bad = Counter(), Counter(), Counter()
    total = 0
    sums = []
    data = [r for r in rows[head + 1:]]
    for n, r in enumerate(data):
        part, lot = _text(r[ix['PART-NO']]), _text(r[ix['LOT-NO']]).upper()
        if not part and not lot:
            # 맨 아래 합계 줄과 빈 줄만 넘김. 가운데에 있으면 줄이 깨진 것으로 봄
            if any(_text(x[ix['LOT-NO']]) for x in data[n + 1:]):
                bad['품번과 LOT이 모두 빈 줄'] += 1
            elif any(_text(c) for i, c in enumerate(r) if i != ix['수량']):
                bad['품번과 LOT 없이 다른 값만 있는 줄'] += 1
            elif _text(r[ix['수량']]):
                sums.append(r[ix['수량']])
            continue
        if not part:
            bad['품번이 빈 줄'] += 1
        if not lot:
            bad['LOT 번호가 빈 줄'] += 1
            continue
        if not LOT.match(lot):
            bad['LOT 번호 형식이 다른 줄'] += 1
        q = r[ix['수량']]
        if isinstance(q, bool) or not isinstance(q, (int, float)) or not 0 < q < 1e9:
            bad['수량이 숫자가 아니거나 0 이하인 줄'] += 1
        else:
            total += q
        if not _text(r[ix['창고명']]):
            bad['창고가 빈 줄'] += 1
        lots[lot] += 1
        places[_text(r[ix['창고명']])] += 1
    # 합계 줄은 하나만, 합계 수식이거나 실제 합계와 같은 숫자일 때만 인정
    def is_sum(s):
        if isinstance(s, str):
            return bool(re.match(r'=(SUBTOTAL|SUM)\(', s, re.I))
        return isinstance(s, (int, float)) and not isinstance(s, bool) and abs(s - total) < 0.01
    if len(sums) > 1 or not all(map(is_sum, sums)):
        bad['합계가 맞지 않는 줄'] += len(sums)
    if not lots:
        raise BadFile('재고 줄이 없습니다.')
    dup = sum(1 for c in lots.values() if c > 1)
    if dup:
        bad['두 번 이상 나온 LOT'] = dup
    if bad:
        raise BadFile('내용을 확인해야 합니다: ' + ', '.join(f'{k} {v}개' for k, v in bad.items()))
    count = sum(lots.values())
    if expect_rows is not None and expect_rows != count:
        raise BadFile(f'화면에는 {expect_rows}건인데 파일에는 {count}건입니다.')
    gone = [w for w in warehouses or [] if w not in places]
    if gone:
        raise BadFile(f'있어야 할 창고 {len(gone)}곳이 파일에 없습니다. 전체 조회인지 확인하세요.')
    made = wb.properties.created
    return {'lots': count, 'quantity': round(total, 2), 'warehouses': len(places),
            'file_created': made.isoformat() if made else None}
