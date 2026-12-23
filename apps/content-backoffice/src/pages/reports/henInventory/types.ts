/**
 * Poultry inventory report (CHICK, HEN, ROOSTER).
 *
 * Stock per hen-house org = net poultry headcount on ledger 1300 (debit +, credit −).
 * Slaughter (levágás) = every member-pocket debit from inventory 1300 (tagi készletkivét).
 * Intake = external credits to 1300 (not member pocket), from the report range start.
 */

import type { DateRangePreset } from '../shared/reportDateRange';

export type { DateRangePreset };

export type HenInventoryKpis = {
  /** Stock across all alom at end of the selected range. */
  totalStock: number;
  slaughterInPeriod: number;
  mortalityInPeriod: number;
  intakeInPeriod: number;
};

export type HenStockTimeseriesPoint = {
  period: string;
  /** Alom display name → head count at end of period. */
  byAlom: Record<string, number>;
};

export type HenAlomRow = {
  alomName: string;
  stockEnd: number;
  intake: number;
  mortality: number;
};

export type HenMemberOutflowRow = {
  memberId: string;
  memberName: string;
  accountLabel: string;
  slaughterQty: number;
};

export type HenOutflowTimeseriesPoint = {
  period: string;
  /** memberId → slaughter (member outflow) qty in bucket */
  slaughterByMember: Record<string, number>;
};

export type HenInventoryReport = {
  kpis: HenInventoryKpis;
  stockTimeseries: HenStockTimeseriesPoint[];
  byAlom: HenAlomRow[];
  outflowTimeseries: HenOutflowTimeseriesPoint[];
  byMember: HenMemberOutflowRow[];
};

export type HenInventoryStatus = 'loading' | 'success' | 'empty' | 'error';
