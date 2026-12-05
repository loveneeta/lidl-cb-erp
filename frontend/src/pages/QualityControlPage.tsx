import React, { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Batch, Department } from '../types';

interface QcItem {
  id: string;
  batchId: string;
  departmentId: string;
  inspectedQty: number;
  passedQty: number;
  rejectedQty: number;
  reworkQty: number;
  defectNotes: string | null;
  inspectedAt: string;
}

export function QualityControlPage() {
  const { hasPermission } = useAuth();
  const canInspect = hasPermission('qc:inspect');

  const [inspections, setInspections] = useState<QcItem[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [batchId, setBatchId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [reworkTargetDeptId, setReworkTargetDeptId] = useState('');
  const [inspectedQty, setInspectedQty] = useState(20);
  const [passedQty, setPassedQty] = useState(18);
  const [rejectedQty, setRejectedQty] = useState(1);
  const [reworkQty, setReworkQty] = useState(1);
  const [defectNotes, setDefectNotes] = useState('');

  const loadAll = async () => {
    try {
      const [i, b, d] = await Promise.all([
        apiRequest<QcItem[]>('/api/qc/inspections'),
        apiRequest<Batch[]>('/api/production/batches'),
        apiRequest<Department[]>('/api/departments'),
      ]);
      setInspections(i);
      setBatches(b);
      setDepartments(d);
      if (b.length > 0 && !batchId) setBatchId(b[0].id);
      if (d.length > 0 && !departmentId) {
        setDepartmentId(d.find((x) => x.code === 'CHECKING')?.id ?? d[0].id);
        setReworkTargetDeptId(d.find((x) => x.code === 'SANDING')?.id ?? '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load QC data');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/qc/inspections', {
        method: 'POST',
        body: JSON.stringify({
          batchId,
          departmentId,
          inspectedQty: Number(inspectedQty),
          passedQty: Number(passedQty),
          rejectedQty: Number(rejectedQty),
          reworkQty: Number(reworkQty),
          reworkTargetDepartmentId: reworkQty > 0 && reworkTargetDeptId ? reworkTargetDeptId : null,
          defectNotes: defectNotes || undefined,
        }),
      });
      setDefectNotes('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'QC recording failed');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <ShieldAlert className="h-6 w-6 text-sky-400" />
          Quality Control &amp; Rework Routing
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Record stage inspections, track rejections, and route rework pieces back to target departments.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {canInspect && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3"
        >
          <div className="text-sm font-semibold text-white">Log QC Inspection</div>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs">
            <select
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchNumber}
                </option>
              ))}
            </select>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  At: {d.code}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={inspectedQty}
              onChange={(e) => setInspectedQty(Number(e.target.value))}
              placeholder="Inspected"
              className="px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
            />
            <input
              type="number"
              min={0}
              value={passedQty}
              onChange={(e) => setPassedQty(Number(e.target.value))}
              placeholder="Passed"
              className="px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
            />
            <input
              type="number"
              min={0}
              value={rejectedQty}
              onChange={(e) => setRejectedQty(Number(e.target.value))}
              placeholder="Rejected"
              className="px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
            />
            <input
              type="number"
              min={0}
              value={reworkQty}
              onChange={(e) => setReworkQty(Number(e.target.value))}
              placeholder="Rework"
              className="px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
            <select
              value={reworkTargetDeptId}
              onChange={(e) => setReworkTargetDeptId(e.target.value)}
              className="px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
            >
              <option value="">No Rework Routing</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  Route Rework To: {d.code}
                </option>
              ))}
            </select>
            <input
              placeholder="Defect / Inspection Notes"
              value={defectNotes}
              onChange={(e) => setDefectNotes(e.target.value)}
              className="px-3 py-2 rounded bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <button
            type="submit"
            disabled={!batchId}
            className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold cursor-pointer"
          >
            Record Inspection
          </button>
        </form>
      )}

      <div className="md:hidden space-y-2.5">
        {inspections.map((ins) => (
          <div
            key={ins.id}
            className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 space-y-1.5 text-xs"
          >
            <div className="text-slate-400">{new Date(ins.inspectedAt).toLocaleString()}</div>
            <div className="grid grid-cols-4 gap-1.5 text-center pt-1">
              <div className="rounded bg-slate-950 p-1.5">
                <div className="text-[10px] text-slate-400">Insp</div>
                <div className="font-bold text-white">{ins.inspectedQty}</div>
              </div>
              <div className="rounded bg-slate-950 p-1.5">
                <div className="text-[10px] text-slate-400">Pass</div>
                <div className="font-bold text-emerald-400">{ins.passedQty}</div>
              </div>
              <div className="rounded bg-slate-950 p-1.5">
                <div className="text-[10px] text-slate-400">Rej</div>
                <div className="font-bold text-rose-400">{ins.rejectedQty}</div>
              </div>
              <div className="rounded bg-slate-950 p-1.5">
                <div className="text-[10px] text-slate-400">Rwk</div>
                <div className="font-bold text-amber-300">{ins.reworkQty}</div>
              </div>
            </div>
            {ins.defectNotes && <div className="text-slate-400 pt-1">{ins.defectNotes}</div>}
          </div>
        ))}
      </div>

      <div className="hidden md:block rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-950/60 uppercase text-slate-400 border-b border-slate-800">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Inspected</th>
              <th className="px-4 py-3">Passed</th>
              <th className="px-4 py-3">Rejected</th>
              <th className="px-4 py-3">Rework</th>
              <th className="px-4 py-3">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {inspections.map((ins) => (
              <tr key={ins.id}>
                <td className="px-4 py-2.5 text-slate-400">
                  {new Date(ins.inspectedAt).toLocaleString()}
                </td>
                <td className="px-4 py-2.5 text-white font-semibold">{ins.inspectedQty}</td>
                <td className="px-4 py-2.5 text-emerald-400">{ins.passedQty}</td>
                <td className="px-4 py-2.5 text-rose-400">{ins.rejectedQty}</td>
                <td className="px-4 py-2.5 text-amber-300">{ins.reworkQty}</td>
                <td className="px-4 py-2.5 text-slate-400">{ins.defectNotes ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
