import { describe, expect, it } from 'vitest';

import { changeEndTime, chooseEndDate, moveStart, type QuickAddRange } from './quickAddDates';
import { changeTodoEnd, quickAddTodoError, todoTimesOf } from './quickAddTodo';
import { RANGE_ERROR } from './scheduleFormUtils';

const range = (startTime: string, endTime: string, endDate = '2026-11-14', endDateManual = false): QuickAddRange => ({
  startDate: '2026-11-14',
  startTime,
  endDate,
  endTime,
  endDateManual,
});
const LATE = range('23:30', '00:30', '2026-11-15');

describe('빠른 추가의 일정 ↔ Todo 시각 (US-10, D-167)', () => {
  describe('Todo 탭에 보일 시각', () => {
    it('그날 안에 끝나면 그대로', () => {
      expect(todoTimesOf(range('14:00', '15:00'))).toEqual({ date: '2026-11-14', startTime: '14:00', endTime: '15:00', isShortened: false });
      expect(todoTimesOf(range('23:00', '23:59'))).toMatchObject({ endTime: '23:59', isShortened: false });
    });

    it('다음 날로 넘어가면 그날 24:00(00:00)으로 줄인다', () => {
      expect(todoTimesOf(LATE)).toEqual({ date: '2026-11-14', startTime: '23:30', endTime: '00:00', isShortened: true });
    });

    it('며칠 뒤에 끝나도, 연말이어도 시작한 날 24:00까지', () => {
      expect(todoTimesOf(chooseEndDate(range('10:00', '11:00'), '2026-11-17'))).toMatchObject({ endTime: '00:00', isShortened: true });
      expect(todoTimesOf(moveStart(LATE, '2026-12-31', '23:30'))).toMatchObject({ date: '2026-12-31', endTime: '00:00', isShortened: true });
    });

    it('정확히 자정에 끝나는 일정은 24:00 그대로라 줄인 것이 아니다', () => {
      expect(todoTimesOf(range('23:00', '00:00', '2026-11-15'))).toMatchObject({ endTime: '00:00', isShortened: false });
    });
  });

  describe("Todo에서 고친 뒤 '일정'으로 돌아올 때", () => {
    it('보기만 했으면 원래 종료가 그대로다', () => {
      const before = { ...LATE };
      todoTimesOf(LATE);
      expect(LATE).toEqual(before);
    });

    it('시작만 고쳤으면 원래 길이를 지킨다: 23:30~다음 날 00:30 → 22:00~23:00', () => {
      const moved = moveStart(LATE, '2026-11-14', '22:00');
      expect(moved).toMatchObject({ endDate: '2026-11-14', endTime: '23:00' });
      expect(todoTimesOf(moved)).toMatchObject({ startTime: '22:00', endTime: '23:00', isShortened: false });
    });

    it('날짜만 고쳐도 길이를 지킨다', () => {
      expect(moveStart(LATE, '2026-11-20', '23:30')).toMatchObject({ startDate: '2026-11-20', endDate: '2026-11-21', endTime: '00:30' });
    });

    it('종료를 고쳤으면 고친 종료를 쓴다. 00:00은 그날 24:00 = 다음 날 00:00', () => {
      expect(changeTodoEnd(LATE, '23:45')).toMatchObject({ endDate: '2026-11-14', endTime: '23:45' });
      const midnight = changeTodoEnd(LATE, '00:00');
      expect(midnight).toMatchObject({ endDate: '2026-11-15', endTime: '00:00' });
      expect(todoTimesOf(midnight)).toMatchObject({ endTime: '00:00', isShortened: false });
    });

    it('종료를 고치면 직접 고른 종료 날짜는 풀려, 일정의 자동 날짜 규칙으로 돌아간다 (D-112)', () => {
      const edited = changeTodoEnd(chooseEndDate(range('10:00', '11:00'), '2026-11-17'), '12:00');
      expect(edited).toMatchObject({ endDate: '2026-11-14', endTime: '12:00', endDateManual: false });
      expect(changeEndTime(edited, '09:00').endDate).toBe('2026-11-15');
    });

    it('종료 다음에 시작을 고쳐도 고친 길이를 지킨다', () => {
      expect(moveStart(changeTodoEnd(LATE, '23:45'), '2026-11-14', '20:00')).toMatchObject({ endDate: '2026-11-14', endTime: '20:15' });
    });
  });

  describe('Todo 시각의 오류', () => {
    it('종료가 시작과 같거나 이르면 오류. 다음 날로 넘기지 않는다', () => {
      expect(quickAddTodoError(changeTodoEnd(range('10:00', '11:00'), '10:00'))).toBe(RANGE_ERROR.same);
      const early = changeTodoEnd(range('10:00', '11:00'), '09:00');
      expect(early.endDate).toBe('2026-11-14');
      expect(quickAddTodoError(early)).toBe(RANGE_ERROR.earlier);
    });

    it('24:00까지와 줄인 시각은 오류가 아니다', () => {
      expect(quickAddTodoError(changeTodoEnd(range('23:59', '00:59', '2026-11-15'), '00:00'))).toBeNull();
      expect(quickAddTodoError(LATE)).toBeNull();
    });
  });

  it('어느 시각에서 시작해도 Todo는 자정을 넘지 않는다', () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const moved = moveStart(range('10:00', '13:30'), '2026-11-14', `${String(hour).padStart(2, '0')}:00`);
      const { startTime, endTime } = todoTimesOf(moved);
      const end = endTime === '00:00' ? '24:00' : endTime;
      expect(end > startTime && end <= '24:00').toBe(true);
    }
  });
});
