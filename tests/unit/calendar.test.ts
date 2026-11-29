import { describe, expect, it } from 'vitest';
import {
  buildMonthCalendarGrid,
  formatCompactIdrShort,
  getSpendingHeatmapLevel,
  projectRecurringDatesInMonth,
} from '@/domain/calendar';

describe('calendar domain helpers', () => {
  it('builds a full 7-column month grid starting Monday or Sunday', () => {
    const mondayGrid = buildMonthCalendarGrid('2026-11', 1, '2026-11-29');
    expect(mondayGrid.length % 7).toBe(0);
    // 2026-11-01 is Sunday; with Monday start, grid begins 2026-10-26
    expect(mondayGrid[0]?.date).toBe('2026-10-26');
    expect(mondayGrid[0]?.isCurrentMonth).toBe(false);

    const todayCell = mondayGrid.find((c) => c.date === '2026-11-29');
    expect(todayCell?.isToday).toBe(true);
    expect(todayCell?.isCurrentMonth).toBe(true);

    const sundayGrid = buildMonthCalendarGrid('2026-11', 0, '2026-11-29');
    expect(sundayGrid[0]?.date).toBe('2026-11-01');
    expect(sundayGrid[0]?.isCurrentMonth).toBe(true);
  });

  it('projects active recurring occurrences inside the target month', () => {
    const weeklyDates = projectRecurringDatesInMonth(
      {
        isActive: true,
        frequency: 'weekly',
        interval: 1,
        anchorDay: null,
        startDate: '2026-11-02',
        endDate: '2026-11-25',
        nextRunDate: '2026-11-02',
      },
      '2026-11'
    );
    expect(weeklyDates).toEqual([
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
    ]);

    const inactiveDates = projectRecurringDatesInMonth(
      {
        isActive: false,
        frequency: 'monthly',
        interval: 1,
        anchorDay: 15,
        startDate: '2026-11-15',
        endDate: null,
        nextRunDate: '2026-11-15',
      },
      '2026-11'
    );
    expect(inactiveDates).toEqual([]);
  });

  it('computes spending heatmap quartiles and compact IDR labels', () => {
    expect(getSpendingHeatmapLevel(0, 100_000)).toBe(0);
    expect(getSpendingHeatmapLevel(20_000, 100_000)).toBe(1);
    expect(getSpendingHeatmapLevel(50_000, 100_000)).toBe(2);
    expect(getSpendingHeatmapLevel(70_000, 100_000)).toBe(3);
    expect(getSpendingHeatmapLevel(100_000, 100_000)).toBe(4);

    expect(formatCompactIdrShort(125_000)).toBe('125rb');
    expect(formatCompactIdrShort(1_500_000)).toBe('1,5jt');
    expect(formatCompactIdrShort(950)).toBe('950');
  });
});
