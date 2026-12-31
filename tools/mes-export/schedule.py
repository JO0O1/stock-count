"""15시, 17시 예약의 판단 부분. 설계와 모의 시험용이며 실제 예약은 등록하지 않음.

규칙
- 정한 시각부터 늦어도 grace분 안에만 시작. PC가 꺼져 있다가 늦게 켜지면 건너뛰고 사람에게 알림
- 같은 날 같은 시각은 한 번만. 실패해도 저절로 다시 하지 않음 (사람이 확인한 뒤 직접 실행)
"""
from datetime import datetime, timedelta


def due(now, times, done, grace=10):
    """지금 해야 할 예약 (날짜, 'HH:MM')과, 놓친 예약 목록"""
    run, missed = None, []
    for hhmm in sorted(times):
        at = datetime.combine(now.date(), datetime.strptime(hhmm, '%H:%M').time())
        key = (now.date().isoformat(), hhmm)
        if now < at or key in done:
            continue
        if now - at <= timedelta(minutes=grace):
            run = key
        else:
            missed.append(key)
    return run, missed
