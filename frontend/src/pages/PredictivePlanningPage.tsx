import React, { useEffect, useState } from 'react';
import { BrainCircuit, RefreshCw, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface ForecastRunData {
  id: string;
  triggeredByEvent: string;
  runAt: string;
  horizonDays: number;
  stageForecasts: Array<{
    id: string;
    dayIndex: number;
    forecastDate: string;
    openingQueue: number;
    incomingFromUpstream: number;
    availableCapacity: number;
    plannedOutput: number;
    endingQueue: number;
    isBottleneck: boolean;
    capacityShortfall: number;
    batch: { id: string; batchNumber: string; plannedQuantity: number };
    department: { id: string; code: string; name: string; sequenceOrder: number };
  }>;
  recommendations: Array<{
    id: string;
    severity: 'INFO' | 'WARNING' | 'CRITICAL';
    type: string;
    message: string;
    targetDate: string | null;
    targetQty: number | null;
    batch: { batchNumber: string } | null;
    department: { code: string } | null;
  }>;
}

interface PredictiveSummary {
  hasForecast: boolean;
  tomorrowTargetsByDept: Array<{ code: string; name: string; day1Qty: number; day2Qty: number }>;
  upstreamArrivalsByDept: Array<{ code: string; name: string; incomingDay1And2: number }>;
  insufficientCapacityDepts: Array<{ code: string; name: string; maxShortfall: number; firstDay: number }>;
  atRiskBatches: Array<{ id: string; message: string }>;
}

export function PredictivePlanningPage() {
  const { hasPermission } = useAuth();
  const canRun = hasPermission('predictive:run');

  const [forecast, setForecast] = useState<ForecastRunData | null>(null);
  const [summary, setSummary] = useState<PredictiveSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLatest = async () => {
    try {
      const [data, sum] = await Promise.all([
        apiRequest<ForecastRunData | null>('/api/predictive/latest'),
        apiRequest<PredictiveSummary>('/api/dashboard/predictive-summary'),
      ]);
      setForecast(data);
      setSummary(sum);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load forecast');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLatest();
  }, []);

  const handleRecalculate = async () => {
    setRunning(true);
    setError(null);
    try {
      await apiRequest<ForecastRunData>('/api/predictive/run', {
        method: 'POST',
        body: JSON.stringify({ horizonDays: 30 }),
      });
      await loadLatest();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Forecast run failed');
    } finally {
      setRunning(false);
    }
  };

  if (loading) {
    return <div className="text-slate-400 text-sm">Loading predictive planning engine...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <BrainCircuit className="h-6 w-6 text-amber-400" />
            Predictive Next-Step Planning Engine
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Deterministic stage-to-stage overlapping simulation, bottleneck detection, and next-day capacity targets.
          </p>
        </div>

        {canRun && (
          <button
            onClick={() => void handleRecalculate()}
            disabled={running}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-sm font-semibold cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${running ? 'animate-spin' : ''}`} />
            {running ? 'Simulating...' : 'Run Predictive Engine'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {!forecast ? (
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-8 text-center text-slate-400 text-sm">
          No forecast run recorded yet. Click &ldquo;Run Predictive Engine&rdquo; to simulate active batches.
        </div>
      ) : (
        <>
          <div className="text-xs text-slate-400">
            Run ID: <span className="font-mono text-slate-200">{forecast.id}</span> · Triggered by:{' '}
            <span className="text-amber-300">{forecast.triggeredByEvent}</span> ·{' '}
            {new Date(forecast.runAt).toLocaleString()}
          </div>

          {summary?.hasForecast && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
                <div className="text-xs font-semibold text-amber-300">
                  1. Produce Tomorrow (Day 1 / Day 2)
                </div>
                <div className="space-y-1 text-xs">
                  {summary.tomorrowTargetsByDept.map((d) => (
                    <div key={d.code} className="flex justify-between text-slate-300">
                      <span className="font-mono">{d.code}</span>
                      <span className="font-semibold text-white">
                        {d.day1Qty} / {d.day2Qty} pcs
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
                <div className="text-xs font-semibold text-sky-300">
                  2. Incoming from Upstream (48h)
                </div>
                <div className="space-y-1 text-xs">
                  {summary.upstreamArrivalsByDept
                    .filter((d) => d.incomingDay1And2 > 0)
                    .map((d) => (
                      <div key={d.code} className="flex justify-between text-slate-300">
                        <span className="font-mono">{d.code}</span>
                        <span className="font-semibold text-sky-300">
                          +{d.incomingDay1And2} pcs
                        </span>
                      </div>
                    ))}
                </div>
              </div>

              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
                <div className="text-xs font-semibold text-rose-300">
                  3. Insufficient Capacity (Bottlenecks)
                </div>
                <div className="space-y-1 text-xs">
                  {summary.insufficientCapacityDepts.length === 0 ? (
                    <div className="text-emerald-400">All departments balanced.</div>
                  ) : (
                    summary.insufficientCapacityDepts.map((b) => (
                      <div key={b.code} className="flex justify-between text-rose-200">
                        <span className="font-mono">{b.code}</span>
                        <span>-{b.maxShortfall} pcs (Day {b.firstDay})</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
                <div className="text-xs font-semibold text-amber-400">
                  4. Batches at Risk of Delay
                </div>
                <div className="space-y-1 text-xs">
                  {summary.atRiskBatches.length === 0 ? (
                    <div className="text-emerald-400">No batches at risk of delay.</div>
                  ) : (
                    summary.atRiskBatches.map((r) => (
                      <div key={r.id} className="text-rose-200">
                        {r.message}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              Actionable Recommendations ({forecast.recommendations.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {forecast.recommendations.map((rec) => {
                const isCrit = rec.severity === 'CRITICAL';
                const isWarn = rec.severity === 'WARNING';
                return (
                  <div
                    key={rec.id}
                    className={`rounded-xl p-4 border text-sm flex items-start gap-3 ${
                      isCrit
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                        : isWarn
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-slate-900 border-slate-800 text-slate-200'
                    }`}
                  >
                    {isCrit || isWarn ? (
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    ) : (
                      <Info className="h-4 w-4 text-sky-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="text-[11px] font-mono uppercase opacity-75">{rec.type}</div>
                      <div className="mt-0.5">{rec.message}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="md:hidden space-y-2.5">
            <div className="text-sm font-semibold text-white">Stage-by-Stage Daily Simulation</div>
            {forecast.stageForecasts.slice(0, 40).map((sf) => (
              <div
                key={sf.id}
                className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-amber-300">
                    Day {sf.dayIndex} · {sf.forecastDate.slice(0, 10)}
                  </span>
                  {sf.isBottleneck ? (
                    <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">
                      Bottleneck (-{sf.capacityShortfall})
                    </span>
                  ) : (
                    <span className="text-emerald-400 text-[10px]">Balanced</span>
                  )}
                </div>
                <div className="font-semibold text-white">
                  {sf.batch.batchNumber} · {sf.department.code}
                </div>
                <div className="text-slate-400">
                  Queue: {sf.openingQueue} + {sf.incomingFromUpstream} · Cap: {sf.availableCapacity} ·
                  Out: <strong className="text-emerald-400">{sf.plannedOutput}</strong>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-800 text-sm font-semibold text-white">
              Stage-by-Stage Daily Schedule Simulation
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Day</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Batch</th>
                  <th className="px-4 py-2.5">Department</th>
                  <th className="px-4 py-2.5">Opening + Incoming</th>
                  <th className="px-4 py-2.5">Capacity</th>
                  <th className="px-4 py-2.5">Planned Output</th>
                  <th className="px-4 py-2.5">Ending Queue</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {forecast.stageForecasts.slice(0, 60).map((sf) => (
                  <tr key={sf.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2 font-mono text-amber-300">Day {sf.dayIndex}</td>
                    <td className="px-4 py-2 text-slate-400">{sf.forecastDate.slice(0, 10)}</td>
                    <td className="px-4 py-2 font-mono text-white">{sf.batch.batchNumber}</td>
                    <td className="px-4 py-2 text-slate-200">{sf.department.code}</td>
                    <td className="px-4 py-2 text-slate-300">
                      {sf.openingQueue} + {sf.incomingFromUpstream}
                    </td>
                    <td className="px-4 py-2 text-slate-300">{sf.availableCapacity}</td>
                    <td className="px-4 py-2 font-semibold text-emerald-400">{sf.plannedOutput}</td>
                    <td className="px-4 py-2 text-slate-300">{sf.endingQueue}</td>
                    <td className="px-4 py-2">
                      {sf.isBottleneck ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 text-rose-300">
                          <AlertTriangle className="h-3 w-3" /> Bottleneck (-{sf.capacityShortfall})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> Balanced
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
