import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Warehouse,
  Gauge,
  Clock,
  ArrowLeftRight,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../api/client';

interface DashboardOverview {
  kpis: {
    totalPlannedQuantity: number;
    totalActualCompleted: number;
    achievementPct: number;
    activeBatchCount: number;
    delayedBatchCount: number;
    bottleneckCount: number;
    centralStoreStock: number;
    pendingTransfersCount: number;
  };
  departmentMetrics: Array<{
    departmentId: string;
    code: string;
    name: string;
    sequenceOrder: number;
    dailyCapacity: number;
    availableWip: number;
    eligibleForTransfer: number;
    day1Predicted: number;
    tomorrowPredicted: number;
    output24h: number;
    isBottleneck: boolean;
    machineUtilizationPct: number | null;
    employeeProductivityPiecesPerStaff: number;
  }>;
  delayedBatches: Array<{
    batchId: string;
    batchNumber: string;
    orderNumber: string;
    productCode: string;
    plannedQuantity: number;
    targetDeliveryDate: string;
    expectedCompletionDate: string;
  }>;
}

export function ExecutiveDashboardPage() {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = () => {
    setLoading(true);
    setError(null);
    apiRequest<DashboardOverview>('/api/dashboard/overview')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (error) {
    return (
      <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-sm text-rose-300 flex flex-wrap items-center justify-between gap-3">
        <span>{error}</span>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-4 py-2 min-h-[44px] rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (loading || !data) {
    return <div className="text-slate-400 text-sm py-8 text-center">Loading production dashboard...</div>;
  }

  const { kpis } = data;
  const totalTodayTarget = data.departmentMetrics.reduce((s, d) => s + d.dailyCapacity, 0);
  const total24hActual = data.departmentMetrics.reduce((s, d) => s + d.output24h, 0);
  const todayProgressPct =
    totalTodayTarget > 0 ? Math.min(100, Math.round((total24hActual / totalTodayTarget) * 100)) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">Executive Production Dashboard</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Real-time WIP, daily targets, bottlenecks, delayed batches, and central store stock.
          </p>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Compact Mobile-First KPI Grid (2 cols on 320px+, 3 cols on sm, 6 cols on lg) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-400 flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-amber-400 shrink-0" /> Planned Qty
          </div>
          <div className="text-xl sm:text-2xl font-bold text-white mt-1">
            {kpis.totalPlannedQuantity.toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-400 flex items-center gap-1.5">
            <Gauge className="h-3.5 w-3.5 text-emerald-400 shrink-0" /> Actual Output
          </div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-400 mt-1">
            {kpis.totalActualCompleted.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400">{kpis.achievementPct}% overall</div>
        </div>
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-400 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-rose-400 shrink-0" /> Bottlenecks
          </div>
          <div className="text-xl sm:text-2xl font-bold text-rose-400 mt-1">
            {kpis.bottleneckCount}
          </div>
        </div>
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-400 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-amber-300 shrink-0" /> Delayed
          </div>
          <div className="text-xl sm:text-2xl font-bold text-amber-300 mt-1">
            {kpis.delayedBatchCount}
          </div>
        </div>
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-400 flex items-center gap-1.5">
            <ArrowLeftRight className="h-3.5 w-3.5 text-sky-400 shrink-0" /> Approvals
          </div>
          <div className="text-xl sm:text-2xl font-bold text-sky-400 mt-1">
            {kpis.pendingTransfersCount}
          </div>
        </div>
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 sm:p-4">
          <div className="text-[11px] sm:text-xs text-slate-400 flex items-center gap-1.5">
            <Warehouse className="h-3.5 w-3.5 text-emerald-400 shrink-0" /> Store Stock
          </div>
          <div className="text-xl sm:text-2xl font-bold text-white mt-1">
            {kpis.centralStoreStock.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Mobile Today's Target vs Actual Bar */}
      <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-white">24h Plant Output vs Daily Capacity</span>
          <span className="text-amber-300 font-mono">
            {total24hActual} / {totalTodayTarget} pcs ({todayProgressPct}%)
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-amber-400 rounded-full transition-all"
            style={{ width: `${todayProgressPct}%` }}
          />
        </div>
      </div>

      {/* Delayed Batches Alert */}
      {data.delayedBatches.length > 0 && (
        <div className="rounded-xl bg-rose-500/5 border border-rose-500/30 p-4 space-y-2">
          <div className="text-sm font-semibold text-rose-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" /> Batches at Risk of Delay (
            {data.delayedBatches.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            {data.delayedBatches.map((b) => (
              <div
                key={b.batchId}
                className="rounded-lg bg-slate-950/80 border border-rose-500/20 px-3 py-2 flex flex-wrap justify-between gap-1"
              >
                <span className="font-mono text-white">
                  {b.batchNumber} ({b.productCode})
                </span>
                <span className="text-rose-300">
                  Exp: {b.expectedCompletionDate.slice(0, 10)} · Due:{' '}
                  {b.targetDeliveryDate.slice(0, 10)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-2.5">
        <div className="text-sm font-semibold text-white">Department WIP &amp; Targets</div>
        {data.departmentMetrics.map((d) => (
          <div
            key={d.departmentId}
            className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono text-xs font-bold text-white">
                #{d.sequenceOrder} {d.code}
              </div>
              {d.isBottleneck ? (
                <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-semibold">
                  BOTTLENECK
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">Cap {d.dailyCapacity}/d</span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-slate-950 p-2 border border-slate-800">
                <div className="text-[10px] text-slate-400">WIP</div>
                <div className="font-bold text-amber-300">{d.availableWip}</div>
              </div>
              <div className="rounded-lg bg-slate-950 p-2 border border-slate-800">
                <div className="text-[10px] text-slate-400">Ready Trf</div>
                <div className="font-bold text-sky-300">{d.eligibleForTransfer}</div>
              </div>
              <div className="rounded-lg bg-slate-950 p-2 border border-slate-800">
                <div className="text-[10px] text-slate-400">Tomorrow</div>
                <div className="font-bold text-emerald-400">{d.tomorrowPredicted}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table (md+) */}
      <div className="hidden md:block rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
        <div className="px-4 py-3 border-b border-slate-800 text-sm font-semibold text-white">
          Department-Wise WIP, Targets &amp; Utilization
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950/60 uppercase text-slate-400 border-b border-slate-800">
            <tr>
              <th className="px-4 py-2.5">Stage</th>
              <th className="px-4 py-2.5">Capacity/d</th>
              <th className="px-4 py-2.5">Available WIP</th>
              <th className="px-4 py-2.5">Ready for Transfer</th>
              <th className="px-4 py-2.5">Day 1 / Tomorrow Target</th>
              <th className="px-4 py-2.5">24h Output</th>
              <th className="px-4 py-2.5">Machine Util / Staff Prod</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {data.departmentMetrics.map((d) => (
              <tr key={d.departmentId} className="hover:bg-slate-800/30">
                <td className="px-4 py-2.5 font-mono text-white">
                  #{d.sequenceOrder} {d.code}
                  {d.isBottleneck && (
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">
                      BOTTLENECK
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-slate-300">{d.dailyCapacity}</td>
                <td className="px-4 py-2.5 font-semibold text-amber-300">{d.availableWip}</td>
                <td className="px-4 py-2.5 text-sky-300">{d.eligibleForTransfer}</td>
                <td className="px-4 py-2.5 text-emerald-400">
                  {d.day1Predicted} / {d.tomorrowPredicted}
                </td>
                <td className="px-4 py-2.5 text-white">{d.output24h}</td>
                <td className="px-4 py-2.5 text-slate-400">
                  {d.machineUtilizationPct !== null ? `${d.machineUtilizationPct}% mach · ` : ''}
                  {d.employeeProductivityPiecesPerStaff} pcs/staff
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
