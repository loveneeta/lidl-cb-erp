import React, { useEffect, useState } from 'react';
import { ArrowRight, Settings2, Check, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Department } from '../types';

export function PipelineOverviewPage() {
  const { hasPermission } = useAuth();
  const canConfigure = hasPermission('departments:configure');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [capacityDraft, setCapacityDraft] = useState<number>(0);
  const [shiftsDraft, setShiftsDraft] = useState<number>(1);
  const [employeesDraft, setEmployeesDraft] = useState<number>(0);
  const [saving, setSaving] = useState(false);

  const loadDepartments = async () => {
    try {
      const data = await apiRequest<Department[]>('/api/departments');
      setDepartments(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pipeline');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDepartments();
  }, []);

  const startEdit = (dept: Department) => {
    if (!dept.processConfig) return;
    setEditingId(dept.id);
    setCapacityDraft(dept.processConfig.dailyCapacityPieces);
    setShiftsDraft(dept.processConfig.shiftsPerDay);
    setEmployeesDraft(dept.processConfig.employeeCount);
  };

  const saveConfig = async (dept: Department) => {
    if (!dept.processConfig) return;
    setSaving(true);
    try {
      await apiRequest(`/api/departments/${dept.id}/config`, {
        method: 'PATCH',
        body: JSON.stringify({
          dailyCapacityPieces: Number(capacityDraft),
          shiftHoursPerDay: Number(dept.processConfig.shiftHoursPerDay),
          shiftsPerDay: Number(shiftsDraft),
          machineCount: dept.processConfig.machineCount,
          employeeCount: Number(employeesDraft),
          requiresMachineAssignment: dept.processConfig.requiresMachineAssignment,
          requiresQcPass: dept.processConfig.requiresQcPass,
          allowPartialTransfer: dept.processConfig.allowPartialTransfer,
        }),
      });
      setEditingId(null);
      await loadDepartments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update configuration');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="text-slate-400 text-sm">Loading 11-stage manufacturing pipeline...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">11-Stage Manufacturing Pipeline</h1>
          <p className="text-sm text-slate-400 mt-1">
            Configurable department process definitions, daily capacities, shifts, and quality gates.
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs font-medium text-emerald-300">
          Phase 1 Foundation Active · PostgreSQL Connected
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {departments.map((dept) => {
          const cfg = dept.processConfig;
          const isEditing = editingId === dept.id;
          return (
            <div
              key={dept.id}
              className="rounded-xl bg-slate-900 border border-slate-800 p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        #{dept.sequenceOrder}
                      </span>
                      <span className="text-xs font-mono text-slate-400">{dept.code}</span>
                    </div>
                    <h2 className="text-base font-semibold text-white mt-2">{dept.name}</h2>
                  </div>

                  {canConfigure && cfg && !isEditing && (
                    <button
                      onClick={() => startEdit(dept)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                      title="Configure capacity"
                    >
                      <Settings2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {dept.description && (
                  <p className="text-xs text-slate-400 mt-1.5">{dept.description}</p>
                )}
              </div>

              {cfg && (
                <div className="pt-3 border-t border-slate-800/80 space-y-2 text-xs">
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-3 gap-2">
                        <label className="block">
                          <span className="text-slate-400">Cap/day</span>
                          <input
                            type="number"
                            value={capacityDraft}
                            onChange={(e) => setCapacityDraft(Number(e.target.value))}
                            className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-400">Shifts</span>
                          <input
                            type="number"
                            min={1}
                            max={3}
                            value={shiftsDraft}
                            onChange={(e) => setShiftsDraft(Number(e.target.value))}
                            className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                          />
                        </label>
                        <label className="block">
                          <span className="text-slate-400">Staff</span>
                          <input
                            type="number"
                            value={employeesDraft}
                            onChange={(e) => setEmployeesDraft(Number(e.target.value))}
                            className="mt-1 w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                          />
                        </label>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => void saveConfig(dept)}
                          disabled={saving}
                          className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500 text-slate-950 font-semibold cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" /> Save
                        </button>
                        <button
                          onClick={() => setEditingId(null)}
                          className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 text-slate-300 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" /> Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-slate-950/70 p-2 border border-slate-800">
                          <div className="text-slate-400">Capacity</div>
                          <div className="text-sm font-bold text-white mt-0.5">
                            {cfg.dailyCapacityPieces}/d
                          </div>
                        </div>
                        <div className="rounded-lg bg-slate-950/70 p-2 border border-slate-800">
                          <div className="text-slate-400">Shifts</div>
                          <div className="text-sm font-bold text-white mt-0.5">
                            {cfg.shiftsPerDay} × {Number(cfg.shiftHoursPerDay)}h
                          </div>
                        </div>
                        <div className="rounded-lg bg-slate-950/70 p-2 border border-slate-800">
                          <div className="text-slate-400">Staff</div>
                          <div className="text-sm font-bold text-white mt-0.5">
                            {cfg.employeeCount}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {cfg.requiresQcPass && (
                          <span className="px-2 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20">
                            QC Gate
                          </span>
                        )}
                        {cfg.requiresMachineAssignment && (
                          <span className="px-2 py-0.5 rounded bg-violet-500/10 text-violet-300 border border-violet-500/20">
                            Machine Assigned
                          </span>
                        )}
                        {dept.isStoreStage && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                            Store Stage
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {dept.sequenceOrder < 11 && (
                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  <span>Admin-approved transfer</span>
                  <ArrowRight className="h-3 w-3" />
                  <span>Stage #{dept.sequenceOrder + 1}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
