import { describe, expect, it } from 'vitest';

import { REPORT_LAYOUT, reportBarAreaMinWidth } from './reportLayout';

describe('reportBarAreaMinWidth', () => {
  it('uses a mobile floor and grows with row count', () => {
    expect(reportBarAreaMinWidth(0, true)).toBe(
      REPORT_LAYOUT.narrowChartFloorPx,
    );
    expect(reportBarAreaMinWidth(12, true)).toBe(
      12 * REPORT_LAYOUT.narrowPixelsPerBand,
    );
    expect(reportBarAreaMinWidth(4, false)).toBe(
      REPORT_LAYOUT.desktopChartFloorPx,
    );
    expect(reportBarAreaMinWidth(20, false)).toBe(
      20 * REPORT_LAYOUT.desktopPixelsPerBand,
    );
  });

  it('widens grouped bar charts when multiple series share a period', () => {
    const stacked = reportBarAreaMinWidth(10, true);
    const groupedThree = reportBarAreaMinWidth(10, true, {
      groupedSeriesCount: 3,
    });
    expect(groupedThree).toBeGreaterThan(stacked);
    expect(groupedThree).toBe(
      Math.ceil(
        10 *
          REPORT_LAYOUT.narrowPixelsPerBand *
          (1 + 2 * REPORT_LAYOUT.groupedBarSeriesWeight),
      ),
    );
  });

  it('caps grouped width when many series share a period', () => {
    const capped = reportBarAreaMinWidth(10, true, { groupedSeriesCount: 12 });
    const atCap = reportBarAreaMinWidth(10, true, {
      groupedSeriesCount: REPORT_LAYOUT.groupedBarSeriesWidthCap,
    });
    expect(capped).toBe(atCap);
  });
});
