import React, { useEffect, useState } from 'react';
import { Wrench, CheckCircle2, AlertTriangle, Plus, Search, Camera } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { BatchStageState, Department, Machine } from '../types';

interface QueueResponse {
  department: Department & { machines: Machine[] };
  stageStates: Array<
    BatchStageState & {
      batch: {
        id: string;
        batchNumber: string;
        plannedQuantity: number;
        product: { code: string; name: string };
        productionOrder: { orderNumber: string; targetDeliveryDate: string };
      };
    }
  >;
  recentLogs: Array<{
    id: string;
    completedQty: number;
    rejectedQty: number;
    reworkQty: number;
    processingMinutes: number;
    loggedAt: string;
    batch: { batchNumber: string };
    machine: { code: string; name: string } | null;
    loggedBy: { fullName: string };
  }>;
}

export function DepartmentWorkspacePage() {
  const { user, hasPermission } = useAuth();
  const canLog = hasPermission('production:log');
  const canConfigure = hasPermission('departments:configure');

  const [departments, setDepartments] = useState<Department[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [queue, setQueue] = useState<QueueResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [batchSearch, setBatchSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Production log form
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [machineId, setMachineId] = useState('');
  const [completedQty, setCompletedQty] = useState(10);
  const [rejectedQty, setRejectedQty] = useState(0);
  const [reworkQty, setReworkQty] = useState(0);
  const [processingMinutes, setProcessingMinutes] = useState(60);
  const [notes, setNotes] = useState('');
  const [attachmentName, setAttachmentName] = useState<string | null>(null);

  // Add machine form
  const [machineCode, setMachineCode] = useState('');
  const [machineName, setMachineName] = useState('');

  useEffect(() => {
    apiRequest<Department[]>('/api/departments')
      .then((list) => {
        setDepartments(list);
        const preferred =
          user?.department?.id ?? list.find((d) => d.code === 'CNC')?.id ?? list[0]?.id ?? '';
        setSelectedDeptId(preferred);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load departments'));
  }, [user?.department?.id]);

  const loadQueue = async (deptId: string) => {
    if (!deptId) return;
    try {
      const data = await apiRequest<QueueResponse>(`/api/production/departments/${deptId}/queue`);
      setQueue(data);
      const activeBatches = data.stageStates.filter((s) => s.availableWip > 0);
      if (activeBatches.length > 0) {
        setSelectedBatchId(activeBatches[0].batchId);
      } else {
        setSelectedBatchId('');
      }
      if (data.department.machines.length > 0) {
        setMachineId(data.department.machines[0].id);
      } else {
        setMachineId('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load department queue');
    }
  };

  useEffect(() => {
    if (selectedDeptId) {
      void loadQueue(selectedDeptId);
    }
  }, [selectedDeptId]);

  const handleLogProduction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatchId || !selectedDeptId || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const noteText = [notes, attachmentName ? `[Photo: ${attachmentName}]` : '']
        .filter(Boolean)
        .join(' ');
      await apiRequest(`/api/production/batches/${selectedBatchId}/log`, {
        method: 'POST',
        body: JSON.stringify({
          departmentId: selectedDeptId,
          machineId: machineId || null,
          completedQty: Number(completedQty),
          rejectedQty: Number(rejectedQty),
          reworkQty: Number(reworkQty),
          processingMinutes: Number(processingMinutes),
          notes: noteText || undefined,
        }),
      });
      setNotes('');
      setAttachmentName(null);
      await loadQueue(selectedDeptId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log production');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeptId) return;
    setError(null);
    try {
      await apiRequest(`/api/departments/${selectedDeptId}/machines`, {
        method: 'POST',
        body: JSON.stringify({
          code: machineCode,
          name: machineName,
          dailyCapacityPieces: 50,
        }),
      });
      setMachineCode('');
      setMachineName('');
      await loadQueue(selectedDeptId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add machine');
    }
  };

  const cfg = queue?.department.processConfig;
  const rules = (cfg?.processRules ?? {}) as {
    checks?: string[];
    gritSequence?: string[];
    curingHours?: number;
  };

  const filteredStates = (queue?.stageStates ?? []).filter((s) => {
    const q = batchSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.batch.batchNumber.toLowerCase().includes(q) ||
      s.batch.product.code.toLowerCase().includes(q) ||
      s.batch.product.name.toLowerCase().includes(q)
    );
  });

  const todayCompleted = (queue?.recentLogs ?? []).reduce((sum, l) => sum + l.completedQty, 0);
  const dailyTarget = cfg?.dailyCapacityPieces ?? 0;
  const targetPct =
    dailyTarget > 0 ? Math.min(100, Math.round((todayCompleted / dailyTarget) * 100)) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white">Department Workspace</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Quick mobile production entry, daily targets, and stage-specific quality rules.
          </p>
        </div>

        <select
          aria-label="Select department"
          value={selectedDeptId}
          onChange={(e) => setSelectedDeptId(e.target.value)}
          className="w-full sm:w-auto min-h-[44px] px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
        >
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              #{d.sequenceOrder} {d.code} — {d.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {queue && (
        <>
          {/* Visible Daily Target vs Actual */}
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-white">
                {queue.department.code} Daily Target vs Logged Output
              </span>
              <span className="font-mono text-amber-300">
                {todayCompleted} / {dailyTarget} pcs ({targetPct}%)
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all"
                style={{ width: `${targetPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
              <div className="text-xs uppercase text-slate-400 font-semibold">Department Rules</div>
              <div className="text-sm font-semibold text-white">
                Capacity: {dailyTarget} pcs/day
              </div>
              <div className="text-xs text-slate-400">
                Shifts: {cfg?.shiftsPerDay} × {Number(cfg?.shiftHoursPerDay ?? 8)}h · Staff:{' '}
                {cfg?.employeeCount}
              </div>
              {rules.gritSequence && (
                <div className="text-xs text-amber-300">
                  Sanding Grits: {rules.gritSequence.join(' → ')}
                </div>
              )}
              {rules.curingHours && (
                <div className="text-xs text-amber-300">Curing Time: {rules.curingHours}h</div>
              )}
              {rules.checks && rules.checks.length > 0 && (
                <div className="pt-1 space-y-1">
                  {rules.checks.map((c) => (
                    <div key={c} className="flex items-center gap-1.5 text-xs text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> {c}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canLog && (
              <form
                onSubmit={handleLogProduction}
                className="lg:col-span-2 rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Wrench className="h-4 w-4 text-amber-400" />
                  Quick Production Entry ({queue.department.code})
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="block">
                    <span className="text-slate-400">Active Batch</span>
                    <select
                      required
                      value={selectedBatchId}
                      onChange={(e) => setSelectedBatchId(e.target.value)}
                      className="mt-1 w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                    >
                      <option value="">Select batch with WIP...</option>
                      {queue.stageStates
                        .filter((s) => s.availableWip > 0)
                        .map((s) => (
                          <option key={s.id} value={s.batchId}>
                            {s.batch.batchNumber} (WIP: {s.availableWip})
                          </option>
                        ))}
                    </select>
                  </label>

                  {cfg?.requiresMachineAssignment && (
                    <label className="block">
                      <span className="text-slate-400">Machine (Required)</span>
                      <select
                        required
                        value={machineId}
                        onChange={(e) => setMachineId(e.target.value)}
                        className="mt-1 w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white"
                      >
                        <option value="">Select machine...</option>
                        {queue.department.machines.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.code} — {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                {/* Numeric-keypad friendly inputs */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <label className="block">
                    <span className="text-slate-400">Completed</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      min={0}
                      value={completedQty}
                      onChange={(e) => setCompletedQty(Number(e.target.value))}
                      className="mt-1 w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-base font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="text-slate-400">Rejected</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      min={0}
                      value={rejectedQty}
                      onChange={(e) => setRejectedQty(Number(e.target.value))}
                      className="mt-1 w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-base font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="text-slate-400">Rework</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      min={0}
                      value={reworkQty}
                      onChange={(e) => setReworkQty(Number(e.target.value))}
                      className="mt-1 w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-base font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="text-slate-400">Mins</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      min={0}
                      value={processingMinutes}
                      onChange={(e) => setProcessingMinutes(Number(e.target.value))}
                      className="mt-1 w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white text-base font-semibold"
                    />
                  </label>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    placeholder="Shift / Operator Notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                  <label className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-300 inline-flex items-center gap-2 cursor-pointer">
                    <Camera className="h-4 w-4 text-amber-400 shrink-0" />
                    <span className="truncate max-w-[140px]">
                      {attachmentName ?? 'Photo / Doc'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => setAttachmentName(e.target.files?.[0]?.name ?? null)}
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!selectedBatchId || submitting}
                  className="w-full sm:w-auto min-h-[48px] px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-sm font-bold cursor-pointer"
                >
                  {submitting ? 'Recording...' : 'Submit Production Log'}
                </button>
              </form>
            )}
          </div>

          {canConfigure && cfg?.requiresMachineAssignment && (
            <form
              onSubmit={handleAddMachine}
              className="rounded-xl bg-slate-900 border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center gap-2.5"
            >
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1">
                <Plus className="h-3.5 w-3.5 text-amber-400" /> Add Machine to {queue.department.code}:
              </span>
              <input
                type="text"
                required
                placeholder="Machine Code (CNC-01)"
                value={machineCode}
                onChange={(e) => setMachineCode(e.target.value)}
                className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              />
              <input
                type="text"
                required
                placeholder="Machine Name"
                value={machineName}
                onChange={(e) => setMachineName(e.target.value)}
                className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white border border-slate-700 cursor-pointer"
              >
                Register Machine
              </button>
            </form>
          )}

          {/* Batch Search */}
          <div className="relative">
            <Search className="h-4 w-4 text-slate-500 absolute left-3 top-3.5" />
            <input
              type="text"
              placeholder="Search batch number or product..."
              value={batchSearch}
              onChange={(e) => setBatchSearch(e.target.value)}
              className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
            />
          </div>

          {/* Mobile WIP Cards (< md) */}
          <div className="md:hidden space-y-2.5">
            {filteredStates.map((st) => (
              <div
                key={st.id}
                className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-amber-300">
                    {st.batch.batchNumber}
                  </span>
                  <span className="text-xs text-slate-400">{st.batch.product.code}</span>
                </div>
                <div className="text-xs text-slate-200">{st.batch.product.name}</div>
                <div className="grid grid-cols-4 gap-1.5 text-center text-xs pt-1">
                  <div className="rounded bg-slate-950 p-1.5">
                    <div className="text-[10px] text-slate-400">WIP</div>
                    <div className="font-bold text-white">{st.availableWip}</div>
                  </div>
                  <div className="rounded bg-slate-950 p-1.5">
                    <div className="text-[10px] text-slate-400">Done</div>
                    <div className="font-bold text-emerald-400">{st.completedQty}</div>
                  </div>
                  <div className="rounded bg-slate-950 p-1.5">
                    <div className="text-[10px] text-slate-400">Rej/Rwk</div>
                    <div className="font-bold text-rose-400">
                      {st.rejectedQty}/{st.reworkQty}
                    </div>
                  </div>
                  <div className="rounded bg-slate-950 p-1.5">
                    <div className="text-[10px] text-slate-400">Trf Rdy</div>
                    <div className="font-bold text-sky-300">{st.eligibleForTransferQty}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop WIP Table (md+) */}
          <div className="hidden md:block rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3">Batch</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Available WIP</th>
                  <th className="px-4 py-3">Completed</th>
                  <th className="px-4 py-3">Rejected / Rework</th>
                  <th className="px-4 py-3">Eligible for Transfer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredStates.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3 font-mono text-xs text-amber-300">
                      {st.batch.batchNumber}
                    </td>
                    <td className="px-4 py-3 text-slate-200">{st.batch.product.name}</td>
                    <td className="px-4 py-3 font-semibold text-white">{st.availableWip}</td>
                    <td className="px-4 py-3 text-emerald-400">{st.completedQty}</td>
                    <td className="px-4 py-3 text-rose-400">
                      {st.rejectedQty} / {st.reworkQty}
                    </td>
                    <td className="px-4 py-3 text-sky-300 font-semibold">
                      {st.eligibleForTransferQty}
                    </td>
                  </tr>
                ))}
                {filteredStates.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                      <AlertTriangle className="h-4 w-4 inline mr-1" />
                      No batches matching filter at {queue.department.code}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
