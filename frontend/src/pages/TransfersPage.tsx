import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, CheckCircle, XCircle, PackageCheck } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Batch, Department } from '../types';

interface TransferItem {
  id: string;
  transferNumber: string;
  requestedQty: number;
  approvedQty: number | null;
  receivedQty: number | null;
  discrepancyQty: number | null;
  status: string;
  rejectionReason: string | null;
  requestedAt: string;
  batch: { id: string; batchNumber: string; product: { code: string; name: string } };
  fromDepartment: { id: string; code: string; name: string };
  toDepartment: { id: string; code: string; name: string };
  requestedBy: { fullName: string };
  reviewedBy: { fullName: string } | null;
  receivedBy: { fullName: string } | null;
}

export function TransfersPage() {
  const { user, hasPermission } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const canRequest = hasPermission('transfers:request');
  const canReceive = hasPermission('transfers:receive');

  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [batchId, setBatchId] = useState('');
  const [fromDeptId, setFromDeptId] = useState('');
  const [toDeptId, setToDeptId] = useState('');
  const [requestedQty, setRequestedQty] = useState(10);

  const loadAll = async () => {
    try {
      const [t, b, d] = await Promise.all([
        apiRequest<TransferItem[]>('/api/transfers'),
        apiRequest<Batch[]>('/api/production/batches'),
        apiRequest<Department[]>('/api/departments'),
      ]);
      setTransfers(t);
      setBatches(b);
      setDepartments(d);
      if (b.length > 0 && !batchId) setBatchId(b[0].id);
      if (d.length > 1 && !fromDeptId) {
        setFromDeptId(d[2]?.id ?? d[0].id);
        setToDeptId(d[3]?.id ?? d[1].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load transfers');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/transfers', {
        method: 'POST',
        body: JSON.stringify({
          batchId,
          fromDepartmentId: fromDeptId,
          toDepartmentId: toDeptId,
          requestedQty: Number(requestedQty),
        }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfer request failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async (id: string, action: 'approve' | 'reject' | 'receive', qty?: number) => {
    if (busyId) return;
    setBusyId(id);
    setError(null);
    try {
      if (action === 'approve') {
        await apiRequest(`/api/transfers/${id}/approve`, {
          method: 'POST',
          body: JSON.stringify({ approvedQty: qty }),
        });
      } else if (action === 'reject') {
        await apiRequest(`/api/transfers/${id}/reject`, {
          method: 'POST',
          body: JSON.stringify({ rejectionReason: 'Rejected by Admin during review' }),
        });
      } else {
        await apiRequest(`/api/transfers/${id}/receive`, {
          method: 'POST',
          body: JSON.stringify({ receivedQty: qty }),
        });
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-white">
          Admin-Controlled Transfers &amp; WIP
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
          Request → Admin Approval → In Transit → Receiving Confirmation.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {canRequest && (
        <form
          onSubmit={handleRequest}
          className="rounded-xl bg-slate-900 border border-slate-800 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <ArrowLeftRight className="h-4 w-4 text-amber-400" />
            Request Stage-to-Stage Transfer
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <select
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchNumber} ({b.plannedQuantity} pcs)
                </option>
              ))}
            </select>
            <select
              value={fromDeptId}
              onChange={(e) => setFromDeptId(e.target.value)}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  From: #{d.sequenceOrder} {d.code}
                </option>
              ))}
            </select>
            <select
              value={toDeptId}
              onChange={(e) => setToDeptId(e.target.value)}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  To: #{d.sequenceOrder} {d.code}
                </option>
              ))}
            </select>
            <input
              type="number"
              inputMode="numeric"
              pattern="[0-9]*"
              min={1}
              required
              value={requestedQty}
              onChange={(e) => setRequestedQty(Number(e.target.value))}
              placeholder="Quantity"
              className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            disabled={!batchId || submitting}
            className="w-full sm:w-auto min-h-[48px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-sm font-bold cursor-pointer"
          >
            {submitting ? 'Submitting...' : 'Submit Transfer Request'}
          </button>
        </form>
      )}

      {/* Mobile Transfer Cards (< md) */}
      <div className="md:hidden space-y-3">
        {transfers.map((t) => (
          <div
            key={t.id}
            className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-amber-300">{t.transferNumber}</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-200 border border-slate-700">
                {t.status}
              </span>
            </div>
            <div className="text-sm font-semibold text-white">
              {t.batch.batchNumber} · {t.fromDepartment.code} → {t.toDepartment.code}
            </div>
            <div className="text-xs text-slate-400">
              Req: {t.requestedQty} · App: {t.approvedQty ?? '—'} · Rec: {t.receivedQty ?? '—'}
            </div>

            {isAdmin && t.status === 'PENDING_ADMIN' && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyId === t.id}
                  onClick={() => void handleAction(t.id, 'approve', t.requestedQty)}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-semibold cursor-pointer"
                >
                  <CheckCircle className="h-4 w-4" /> Approve
                </button>
                <button
                  type="button"
                  disabled={busyId === t.id}
                  onClick={() => void handleAction(t.id, 'reject')}
                  className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-semibold cursor-pointer"
                >
                  <XCircle className="h-4 w-4" /> Reject
                </button>
              </div>
            )}

            {canReceive && t.status === 'APPROVED_IN_TRANSIT' && (
              <button
                type="button"
                disabled={busyId === t.id}
                onClick={() => void handleAction(t.id, 'receive', t.approvedQty ?? t.requestedQty)}
                className="w-full min-h-[44px] flex items-center justify-center gap-1.5 rounded-lg bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-semibold cursor-pointer"
              >
                <PackageCheck className="h-4 w-4" /> Confirm Receipt ({t.approvedQty ?? t.requestedQty} pcs)
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Desktop Table (md+) */}
      <div className="hidden md:block rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
            <tr>
              <th className="px-4 py-3">Transfer #</th>
              <th className="px-4 py-3">Batch</th>
              <th className="px-4 py-3">Route</th>
              <th className="px-4 py-3">Qty (Req / App / Rec)</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {transfers.map((t) => (
              <tr key={t.id} className="hover:bg-slate-800/30">
                <td className="px-4 py-3 font-mono text-xs text-amber-300">{t.transferNumber}</td>
                <td className="px-4 py-3 text-white">{t.batch.batchNumber}</td>
                <td className="px-4 py-3 text-slate-300 text-xs">
                  {t.fromDepartment.code} → {t.toDepartment.code}
                </td>
                <td className="px-4 py-3 text-xs text-slate-300">
                  {t.requestedQty} / {t.approvedQty ?? '—'} / {t.receivedQty ?? '—'}
                </td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-800 text-slate-200 border border-slate-700">
                    {t.status}
                  </span>
                </td>
                <td className="px-4 py-3 flex items-center gap-2">
                  {isAdmin && t.status === 'PENDING_ADMIN' && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => void handleAction(t.id, 'approve', t.requestedQty)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-emerald-500/20 text-emerald-300 text-xs cursor-pointer"
                      >
                        <CheckCircle className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => void handleAction(t.id, 'reject')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-rose-500/20 text-rose-300 text-xs cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </>
                  )}
                  {canReceive && t.status === 'APPROVED_IN_TRANSIT' && (
                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() =>
                        void handleAction(t.id, 'receive', t.approvedQty ?? t.requestedQty)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-sky-500/20 text-sky-300 text-xs cursor-pointer"
                    >
                      <PackageCheck className="h-3.5 w-3.5" /> Confirm Receipt
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
