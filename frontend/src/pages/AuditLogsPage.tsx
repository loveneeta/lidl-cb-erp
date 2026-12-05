import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { AuditLogEntry } from '../types';

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<AuditLogEntry[]>('/api/audit-logs?limit=50')
      .then(setLogs)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load audit logs'));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">System Audit Trail</h1>
        <p className="text-sm text-slate-400 mt-1">
          Immutable log of logins, configuration updates, user changes, and inventory movements.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="md:hidden space-y-2.5">
        {logs.map((log) => (
          <div
            key={log.id}
            className="rounded-xl bg-slate-900 border border-slate-800 p-3.5 space-y-1 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-amber-300">{log.action}</span>
              <span className="text-slate-400">
                {new Date(log.createdAt).toLocaleTimeString()}
              </span>
            </div>
            <div className="text-slate-200">
              {log.user ? `${log.user.fullName} (${log.user.email})` : 'System'}
            </div>
            <div className="text-slate-400">{log.entityType}</div>
          </div>
        ))}
      </div>

      <div className="hidden md:block rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-slate-800/30">
                <td className="px-4 py-3 text-xs text-slate-400">
                  {new Date(log.createdAt).toLocaleString()}
                </td>
                <td className="px-4 py-3 text-slate-200">
                  {log.user ? `${log.user.fullName} (${log.user.email})` : 'System'}
                </td>
                <td className="px-4 py-3 font-mono text-xs text-amber-300">{log.action}</td>
                <td className="px-4 py-3 text-xs text-slate-400">
                  {log.entityType}
                  {log.entityId ? ` · ${log.entityId.slice(0, 10)}...` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
