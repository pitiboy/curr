import {
  Box,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
  type SxProps,
  type Theme,
} from '@mui/material';
import type { ReactNode } from 'react';

/** Layout constants for report charts and wide tables (iPhone 14 Pro ≈ 393 CSS px). */
export const REPORT_LAYOUT = {
  mobileReferenceWidthPx: 393,
  narrowChartFloorPx: 320,
  narrowPixelsPerBand: 40,
  desktopChartFloorPx: 480,
  desktopPixelsPerBand: 36,
  /** Extra width per additional grouped (non-stacked) bar series in one band. */
  groupedBarSeriesWeight: 0.55,
  /** Cap series counted for width so many members do not force multi-screen canvases. */
  groupedBarSeriesWidthCap: 4,
  alomBreakdownTableMinWidthPx: 520,
} as const;

/** Responsive page chrome shared by all report routes. */
export function ReportPageShell({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        boxSizing: 'border-box',
        maxWidth: 1100,
        minWidth: 0,
        mx: 'auto',
        p: { xs: 1, sm: 2 },
        width: '100%',
      }}
    >
      {children}
    </Box>
  );
}

export function ReportPageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <Stack spacing={0.5} sx={{ mb: { xs: 1.5, sm: 2 } }}>
      <Typography
        component="h1"
        sx={{ fontSize: { xs: '1.25rem', sm: '1.5rem' } }}
        variant="h5"
      >
        {title}
      </Typography>
      <Typography color="text.secondary" variant="body2">
        {subtitle}
      </Typography>
    </Stack>
  );
}

const scrollX: SxProps<Theme> = {
  maxWidth: '100%',
  minWidth: 0,
  overflowX: 'auto',
  overflowY: 'hidden',
  overscrollBehaviorX: 'contain',
  // Nested inside `.RaLayout-content` (overflow-x: hidden on mobile); pan-x keeps horizontal drag on iOS WebKit.
  touchAction: 'pan-x pan-y',
  WebkitOverflowScrolling: 'touch',
};

/** Horizontal scroll for wide tables or chart canvases on narrow viewports. */
export function ReportScrollX({
  children,
  minWidth,
}: {
  children: ReactNode;
  minWidth?: number | string | Record<string, number | string>;
}) {
  const resolvedMinWidth =
    typeof minWidth === 'number'
      ? minWidth
      : typeof minWidth === 'string'
        ? minWidth
        : undefined;

  return (
    <Box data-testid="report-scroll-x" sx={scrollX}>
      <Box
        sx={{
          flexShrink: 0,
          // ChartsContainer sx does not reach this wrapper (MUI X attaches sx to the svg layer only).
          '& .MuiChartsSurface-root': {
            touchAction: 'pan-x pan-y !important',
          },
          ...(resolvedMinWidth != null
            ? {
                minWidth: resolvedMinWidth,
                // Charts read container width from layout; min-width alone leaves them at the viewport width.
                width: resolvedMinWidth,
              }
            : { maxWidth: 'none', width: 'max-content' }),
          ...(typeof minWidth === 'object' ? { minWidth } : null),
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

export type ReportBarAreaWidthOptions = {
  /** Grouped (side-by-side) bar count per period; stacked series use 1. */
  groupedSeriesCount?: number;
};

/** Minimum inner width so bar charts stay readable when the page scrolls sideways. */
export function reportBarAreaMinWidth(
  rowCount: number,
  narrow: boolean,
  options?: ReportBarAreaWidthOptions,
): number {
  const base = narrow
    ? REPORT_LAYOUT.narrowChartFloorPx
    : REPORT_LAYOUT.desktopChartFloorPx;
  const perRow = narrow
    ? REPORT_LAYOUT.narrowPixelsPerBand
    : REPORT_LAYOUT.desktopPixelsPerBand;
  const groups = Math.max(1, options?.groupedSeriesCount ?? 1);
  const groupsForWidth = Math.min(
    groups,
    REPORT_LAYOUT.groupedBarSeriesWidthCap,
  );
  const groupScale =
    groupsForWidth > 1
      ? 1 + (groupsForWidth - 1) * REPORT_LAYOUT.groupedBarSeriesWeight
      : 1;
  return Math.max(base, Math.ceil(rowCount * perRow * groupScale));
}

export function useReportChartMetrics() {
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down('sm'));
  return {
    narrow,
    containerMargin: narrow
      ? ({ left: 40, right: 12, top: 16, bottom: 36 } as const)
      : ({ left: 52, right: 16, top: 28, bottom: 40 } as const),
    yAxisWidth: narrow ? 40 : 48,
    bandYAxisWidth: narrow ? 56 : 72,
    historyYAxisWidth: narrow ? 48 : 56,
    projectYAxisWidth: narrow ? 48 : 64,
  };
}
