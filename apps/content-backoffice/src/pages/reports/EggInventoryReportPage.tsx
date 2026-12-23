import {
  Alert,
  Box,
  Button,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useTheme,
} from '@mui/material';
import { BarPlot } from '@mui/x-charts/BarChart';
import { ChartsContainer } from '@mui/x-charts/ChartsContainer';
import { ChartsGrid } from '@mui/x-charts/ChartsGrid';
import { ChartsLegend } from '@mui/x-charts/ChartsLegend';
import { ChartsTooltip } from '@mui/x-charts/ChartsTooltip';
import { ChartsXAxis } from '@mui/x-charts/ChartsXAxis';
import { ChartsYAxis } from '@mui/x-charts/ChartsYAxis';
import { lineClasses, LinePlot, MarkPlot } from '@mui/x-charts/LineChart';
import { PieChart } from '@mui/x-charts/PieChart';
import { useState, type ReactNode } from 'react';
import { Title, useTranslate } from 'react-admin';

import {
  EGG_REPORT_ALOM_NAMES,
  memberTotal,
} from './eggInventory/eggInventory.mock';
import {
  alomProducedDailyAverage,
  linearTrendSeries,
  producedInPeriod,
} from './eggInventory/eggInventory.helpers';
import type {
  EggInventoryReport,
  EggMemberRow,
  EggTimeseriesPoint,
} from './eggInventory/types';
import { useGlobalReportParams } from '../../filters/globalTransactionFiltersAtom';
import { useEggInventoryReport } from './eggInventory/useEggInventoryReport';
import {
  ReportPageHeader,
  ReportPageShell,
  REPORT_LAYOUT,
  ReportScrollX,
  reportBarAreaMinWidth,
  useReportChartMetrics,
} from './shared/reportLayout';

function formatQty(n: number): string {
  return new Intl.NumberFormat('hu-HU').format(n);
}

function formatDailyAvg(n: number): string {
  return new Intl.NumberFormat('hu-HU', {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  }).format(n);
}

function formatMoney(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat('hu-HU', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `${formatQty(n)} ${currency}`;
  }
}

export function EggInventoryReportPage() {
  const translate = useTranslate();
  // Date range + transaction status come from the global sidebar filters.
  const params = useGlobalReportParams();
  const { status, report, reload } = useEggInventoryReport(params);

  return (
    <ReportPageShell>
      <Title title="app.egg_inventory.title" />
      <ReportPageHeader
        subtitle={translate('app.egg_inventory.subtitle')}
        title={translate('app.egg_inventory.title')}
      />

      {status === 'loading' ? <ReportSkeleton /> : null}
      {status === 'error' ? (
        <Alert
          action={
            <Button color="inherit" onClick={reload} size="small">
              {translate('app.egg_inventory.retry')}
            </Button>
          }
          severity="error"
          variant="outlined"
        >
          {translate('app.egg_inventory.error')}
        </Alert>
      ) : null}
      {status === 'empty' ? (
        <Alert severity="info" variant="outlined">
          {translate('app.egg_inventory.empty')}
        </Alert>
      ) : null}
      {status === 'success' && report ? <ReportBody report={report} /> : null}
    </ReportPageShell>
  );
}

type TrendMode = 'total' | 'alom';

/** Distinct flock palette (hue-separated; not theme primary/info/success). */
const EGG_ALOM_COLORS = ['#1B7A4E', '#1D4ED8', '#C2410C'] as const;

function ReportBody({ report }: { report: EggInventoryReport }) {
  const translate = useTranslate();
  const chartMetrics = useReportChartMetrics();
  const { kpis, timeseries, byAlom, byMember } = report;
  const periods = timeseries.map((p) => p.period);
  const bucketCount = timeseries.length;
  const [trendMode, setTrendMode] = useState<TrendMode>('total');
  const alomColors = [...EGG_ALOM_COLORS];

  return (
    <Stack spacing={3}>
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: {
            xs: '1fr',
            sm: 'repeat(3, 1fr)',
            md: 'repeat(5, 1fr)',
          },
        }}
      >
        <KpiTile
          label={translate('app.egg_inventory.kpi.produced')}
          value={kpis.produced}
        />
        <KpiTile
          label={translate('app.egg_inventory.kpi.distributed')}
          value={kpis.distributed}
        />
        <KpiTile
          label={translate('app.egg_inventory.kpi.remaining')}
          value={kpis.remaining}
          warn={kpis.remaining < 0}
        />
        <KpiTile
          label={translate('app.egg_inventory.kpi.internal')}
          value={kpis.internalTotal}
        />
        <KpiTile
          label={translate('app.egg_inventory.kpi.sale')}
          value={kpis.saleTotal}
        />
      </Box>

      <Section title={translate('app.egg_inventory.timeseries_title')}>
        {timeseries.length === 0 ? (
          <Typography color="text.secondary" variant="body2">
            {translate('app.egg_inventory.empty')}
          </Typography>
        ) : (
          <Stack spacing={1.5}>
            <ToggleButtonGroup
              aria-label={translate('app.egg_inventory.trend_mode_label')}
              color="primary"
              exclusive
              onChange={(_e, value: TrendMode | null) => {
                if (value) setTrendMode(value);
              }}
              size="small"
              sx={{ alignSelf: 'flex-start', flexWrap: 'wrap' }}
              value={trendMode}
            >
              <ToggleButton value="total">
                {translate('app.egg_inventory.trend_mode.total')}
              </ToggleButton>
              <ToggleButton value="alom">
                {translate('app.egg_inventory.trend_mode.alom')}
              </ToggleButton>
            </ToggleButtonGroup>
            <ProductionBarTrendChart
              alomColors={alomColors}
              periods={periods}
              timeseries={timeseries}
              trendLabel={translate('app.egg_inventory.trend_total')}
              trendLineLabel={translate('app.egg_inventory.trend_average')}
              trendMode={trendMode}
            />
          </Stack>
        )}
      </Section>

      <Section title={translate('app.egg_inventory.alom_title')}>
        <ReportScrollX
          minWidth={
            chartMetrics.narrow
              ? REPORT_LAYOUT.alomBreakdownTableMinWidthPx
              : undefined
          }
        >
          <Table
            size="small"
            sx={{
              minWidth: chartMetrics.narrow
                ? REPORT_LAYOUT.alomBreakdownTableMinWidthPx
                : undefined,
            }}
          >
            <TableHead>
              <TableRow>
                <TableCell>
                  {translate('app.egg_inventory.alom_name')}
                </TableCell>
                <TableCell align="right">
                  {translate('app.egg_inventory.kpi.produced')}
                </TableCell>
                <TableCell align="right">
                  {translate('app.egg_inventory.kpi.distributed')}
                </TableCell>
                <TableCell align="right">
                  {translate('app.egg_inventory.kpi.remaining')}
                </TableCell>
                <TableCell align="right">
                  {translate('app.egg_inventory.produced_daily_avg')}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {byAlom.map((row) => (
                <TableRow key={row.alomName}>
                  <TableCell>{row.alomName}</TableCell>
                  <TableCell align="right">{formatQty(row.produced)}</TableCell>
                  <TableCell align="right">
                    {formatQty(row.distributed)}
                  </TableCell>
                  <TableCell align="right">
                    {formatQty(row.remaining)}
                  </TableCell>
                  <TableCell align="right">
                    {formatDailyAvg(
                      alomProducedDailyAverage(row.produced, bucketCount) ?? 0,
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {byAlom.length > 0 ? (
                <TableRow>
                  <TableCell>
                    <Typography sx={{ fontWeight: 600 }} variant="body2">
                      {translate('app.egg_inventory.totals_row')}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Typography sx={{ fontWeight: 600 }} variant="body2">
                      {formatQty(kpis.produced)}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Typography sx={{ fontWeight: 600 }} variant="body2">
                      {formatQty(kpis.distributed)}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Typography sx={{ fontWeight: 600 }} variant="body2">
                      {formatQty(kpis.remaining)}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Typography sx={{ fontWeight: 600 }} variant="body2">
                      {formatDailyAvg(
                        alomProducedDailyAverage(kpis.produced, bucketCount) ??
                          0,
                      )}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </ReportScrollX>
      </Section>

      <Section title={translate('app.egg_inventory.members_title')}>
        <Typography color="text.secondary" sx={{ mb: 1.5 }} variant="body2">
          {translate('app.egg_inventory.members_subtitle')}
        </Typography>
        {byMember.length === 0 || timeseries.length === 0 ? (
          <Typography color="text.secondary" variant="body2">
            {translate('app.egg_inventory.empty')}
          </Typography>
        ) : (
          <Stack spacing={2}>
            <MemberTimelineChart
              members={byMember}
              periods={periods}
              timeseries={timeseries}
            />
            <Box
              sx={{
                display: 'grid',
                gap: 2,
                gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
              }}
            >
              <MemberSharePie
                emptyLabel={translate('app.egg_inventory.pie_empty')}
                members={byMember}
                mode="internal"
                title={translate('app.egg_inventory.pie_internal')}
              />
              <MemberSharePie
                emptyLabel={translate('app.egg_inventory.pie_empty')}
                members={byMember}
                mode="sale"
                title={translate('app.egg_inventory.pie_sale')}
              />
            </Box>
            <ReportScrollX minWidth={520}>
              <Table size="small" sx={{ minWidth: 520 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>
                      {translate('app.egg_inventory.member_name')}
                    </TableCell>
                    <TableCell>
                      {translate('app.egg_inventory.member_account')}
                    </TableCell>
                    <TableCell align="right">
                      {translate('app.egg_inventory.kpi.internal')}
                    </TableCell>
                    <TableCell align="right">
                      {translate('app.egg_inventory.sale_qty')}
                    </TableCell>
                    <TableCell align="right">
                      {translate('app.egg_inventory.sale_revenue')}
                    </TableCell>
                    <TableCell align="right">
                      {translate('app.egg_inventory.member_total')}
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {byMember.map((row) => (
                    <TableRow key={row.memberId}>
                      <TableCell>{row.memberName}</TableCell>
                      <TableCell>
                        <Typography
                          component="span"
                          sx={{ fontVariantNumeric: 'tabular-nums' }}
                          variant="body2"
                        >
                          {row.accountLabel}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        {formatQty(row.internalQty)}
                      </TableCell>
                      <TableCell align="right">
                        {formatQty(row.saleQty)}
                      </TableCell>
                      <TableCell align="right">
                        <Typography
                          component="span"
                          sx={{ fontVariantNumeric: 'tabular-nums' }}
                          variant="body2"
                        >
                          {row.saleQty > 0
                            ? formatMoney(row.saleRevenue, row.saleCurrency)
                            : '—'}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        {formatQty(memberTotal(row))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ReportScrollX>
          </Stack>
        )}
      </Section>
    </Stack>
  );
}

function ProductionBarTrendChart({
  timeseries,
  periods,
  alomColors,
  trendLabel,
  trendLineLabel,
  trendMode,
}: {
  timeseries: EggTimeseriesPoint[];
  periods: string[];
  alomColors: string[];
  trendLabel: string;
  trendLineLabel: string;
  trendMode: TrendMode;
}) {
  const theme = useTheme();
  const chartMetrics = useReportChartMetrics();
  const chartWidth = reportBarAreaMinWidth(periods.length, chartMetrics.narrow);
  const totals = timeseries.map(producedInPeriod);
  const totalTrend = linearTrendSeries(totals);
  const alomTrendSeries =
    trendMode === 'alom'
      ? EGG_REPORT_ALOM_NAMES.flatMap((name, index) => {
          const produced = timeseries.map((point) => point.byAlom[name] ?? 0);
          const trend = linearTrendSeries(produced);
          if (trend == null) return [];
          const color = alomColors[index] ?? EGG_ALOM_COLORS[0];
          return [
            {
              type: 'line' as const,
              id: `alom-trend-${index}`,
              label: `${name} (${trendLineLabel})`,
              data: trend,
              color,
              curve: 'linear' as const,
              showMark: false,
            },
          ];
        })
      : [];
  const totalTrendSeries =
    trendMode === 'total' && totalTrend != null
      ? [
          {
            type: 'line' as const,
            id: 'total-trend',
            label: trendLineLabel,
            data: totalTrend,
            color: theme.palette.warning.main,
            curve: 'linear' as const,
            showMark: false,
          },
        ]
      : [];

  return (
    <ReportScrollX minWidth={chartWidth}>
      <ChartsContainer
        height={chartMetrics.narrow ? 250 : 280}
        margin={chartMetrics.containerMargin}
        width={chartWidth}
        series={[
          ...EGG_REPORT_ALOM_NAMES.map((name, index) => ({
            type: 'bar' as const,
            id: name,
            label: name,
            data: timeseries.map((point) => point.byAlom[name] ?? 0),
            stack: 'alom',
            color: alomColors[index] ?? EGG_ALOM_COLORS[0],
          })),
          {
            type: 'line' as const,
            id: 'trend-total',
            label: trendLabel,
            data: totals,
            color: theme.palette.text.primary,
            curve: 'linear' as const,
            showMark: true,
          },
          ...totalTrendSeries,
          ...alomTrendSeries,
        ]}
        sx={{
          [`& .${lineClasses.line}[data-series="total-trend"]`]: {
            strokeDasharray: '6 4',
            strokeWidth: 2,
          },
          [`& .${lineClasses.line}[data-series^="alom-trend-"]`]: {
            strokeDasharray: '6 4',
            strokeWidth: 2,
          },
        }}
        xAxis={[
          {
            id: 'period',
            data: periods,
            scaleType: 'band',
            tickLabelStyle: { fontSize: 11 },
          },
        ]}
        yAxis={[{ id: 'qty', width: chartMetrics.yAxisWidth, min: 0 }]}
      >
        <ChartsGrid horizontal />
        <BarPlot />
        <LinePlot />
        <MarkPlot />
        <ChartsXAxis axisId="period" />
        <ChartsYAxis axisId="qty" />
        <ChartsLegend direction="horizontal" />
        <ChartsTooltip />
      </ChartsContainer>
    </ReportScrollX>
  );
}

const MEMBER_BAR_COLORS = [
  '#346C3E',
  '#C47B2C',
  '#2F6F8F',
  '#8B5A2B',
  '#5C6B4A',
  '#A65D57',
] as const;

function MemberTimelineChart({
  timeseries,
  periods,
  members,
}: {
  timeseries: EggTimeseriesPoint[];
  periods: string[];
  members: EggMemberRow[];
}) {
  const chartMetrics = useReportChartMetrics();
  const chartWidth = reportBarAreaMinWidth(
    periods.length,
    chartMetrics.narrow,
    {
      groupedSeriesCount: members.length,
    },
  );
  return (
    <ReportScrollX minWidth={chartWidth}>
      <ChartsContainer
        height={chartMetrics.narrow ? 250 : 280}
        margin={chartMetrics.containerMargin}
        width={chartWidth}
        series={members.map((member, index) => ({
          type: 'bar' as const,
          id: member.memberId,
          label: member.memberName,
          data: timeseries.map(
            (point) => point.byMemberTotal[member.memberId] ?? 0,
          ),
          // No stack → grouped bars side-by-side per period.
          color: MEMBER_BAR_COLORS[index % MEMBER_BAR_COLORS.length],
        }))}
        xAxis={[
          {
            id: 'period',
            data: periods,
            scaleType: 'band',
            tickLabelStyle: { fontSize: 11 },
          },
        ]}
        yAxis={[{ id: 'qty', width: chartMetrics.yAxisWidth, min: 0 }]}
      >
        <ChartsGrid horizontal />
        <BarPlot />
        <ChartsXAxis axisId="period" />
        <ChartsYAxis axisId="qty" />
        <ChartsLegend direction="horizontal" />
        <ChartsTooltip />
      </ChartsContainer>
    </ReportScrollX>
  );
}

function MemberSharePie({
  title,
  members,
  mode,
  emptyLabel,
}: {
  title: string;
  members: EggMemberRow[];
  mode: 'internal' | 'sale';
  emptyLabel: string;
}) {
  const data = members
    .map((row) => ({
      id: row.memberId,
      label: row.memberName,
      value: mode === 'internal' ? row.internalQty : row.saleQty,
    }))
    .filter((row) => row.value > 0);

  return (
    <Box>
      <Typography sx={{ mb: 0.5 }} variant="subtitle2">
        {title}
      </Typography>
      {data.length === 0 ? (
        <Typography color="text.secondary" variant="body2">
          {emptyLabel}
        </Typography>
      ) : (
        <PieChart
          height={220}
          margin={{ top: 8, bottom: 8, left: 8, right: 8 }}
          series={[
            {
              data,
              innerRadius: 36,
              outerRadius: 88,
              paddingAngle: 1,
              cornerRadius: 2,
              arcLabel: (item) =>
                item.value >= Math.max(...data.map((d) => d.value)) * 0.12
                  ? `${item.value}`
                  : '',
              arcLabelMinAngle: 18,
              valueFormatter: (item) => `${formatQty(item.value)} db`,
            },
          ]}
          slotProps={{
            legend: {
              direction: 'horizontal',
              position: { vertical: 'bottom', horizontal: 'center' },
            },
          }}
        />
      )}
    </Box>
  );
}

function KpiTile({
  label,
  value,
  warn = false,
}: {
  label: string;
  value: number;
  warn?: boolean;
}) {
  return (
    <Paper
      elevation={0}
      sx={{
        border: 1,
        borderColor: 'divider',
        px: 1.5,
        py: 1.25,
      }}
    >
      <Typography color="text.secondary" variant="caption">
        {label}
      </Typography>
      <Typography
        color={warn ? 'warning.main' : 'text.primary'}
        sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}
        variant="h6"
      >
        {formatQty(value)}
        <Typography
          component="span"
          color="text.secondary"
          sx={{ ml: 0.5 }}
          variant="caption"
        >
          db
        </Typography>
      </Typography>
    </Paper>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box>
      <Typography component="h2" sx={{ mb: 1 }} variant="subtitle1">
        {title}
      </Typography>
      <Paper
        elevation={0}
        sx={{
          border: 1,
          borderColor: 'divider',
          maxWidth: '100%',
          minWidth: 0,
          p: { xs: 1, sm: 1.5 },
        }}
      >
        {children}
      </Paper>
    </Box>
  );
}

function ReportSkeleton() {
  return (
    <Stack spacing={2}>
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: {
            xs: '1fr',
            sm: 'repeat(3, 1fr)',
            md: 'repeat(5, 1fr)',
          },
        }}
      >
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} height={72} variant="rounded" />
        ))}
      </Box>
      <Skeleton height={280} variant="rounded" />
      <Skeleton height={160} variant="rounded" />
      <Skeleton height={280} variant="rounded" />
      <Skeleton height={240} variant="rounded" />
    </Stack>
  );
}
