import React, { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { apiRequest } from '../api/client';
import { Department, RoleName } from '../types';

interface UserListItem {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  lastLoginAt: string | null;
  role: { name: RoleName; description: string };
  department: { id: string; code: string; name: string } | null;
}

const ROLES: RoleName[] = [
  'ADMIN',
  'PLANNER',
  'SUPERVISOR',
  'STORE_MANAGER',
  'QC_INSPECTOR',
  'VIEWER',
];

export function UsersPage() {
  const [users, setUsers] = useState<UserListItem[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [roleName, setRoleName] = useState<RoleName>('SUPERVISOR');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    try {
      const [u, d] = await Promise.all([
        apiRequest<UserListItem[]>('/api/auth/users'),
        apiRequest<Department[]>('/api/departments'),
      ]);
      setUsers(u);
      setDepartments(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/auth/users', {
        method: 'POST',
        body: JSON.stringify({
          email,
          fullName,
          password,
          roleName,
          departmentId: departmentId || null,
        }),
      });
      setEmail('');
      setFullName('');
      setPassword('');
      setDepartmentId('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">User &amp; Role Access Control</h1>
        <p className="text-sm text-slate-400 mt-1">
          Manage department supervisors, planners, QC inspectors, and store managers.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <UserPlus className="h-4 w-4 text-amber-400" />
          Create User Account
        </div>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <input
            type="text"
            required
            placeholder="Full Name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
          />
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Password (min 8 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
          />
          <select
            value={roleName}
            onChange={(e) => setRoleName(e.target.value as RoleName)}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
          >
            <option value="">All / No Department</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                #{d.sequenceOrder} {d.code}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold cursor-pointer"
        >
          {submitting ? 'Creating...' : 'Create User'}
        </button>
      </form>

      <div className="md:hidden space-y-2.5">
        {users.map((u) => (
          <div
            key={u.id}
            className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-1.5 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white text-sm">{u.fullName}</span>
              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-medium">
                {u.role.name}
              </span>
            </div>
            <div className="text-slate-300">{u.email}</div>
            <div className="text-slate-400">
              {u.department ? `${u.department.code} (${u.department.name})` : 'Plant-Wide'}
            </div>
          </div>
        ))}
      </div>

      <div className="hidden md:block rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Last Login</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-slate-800/30">
                <td className="px-4 py-3 font-medium text-white">{u.fullName}</td>
                <td className="px-4 py-3 text-slate-300">{u.email}</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-500/15 text-amber-300">
                    {u.role.name}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-400">
                  {u.department ? `${u.department.code} (${u.department.name})` : 'Plant-Wide'}
                </td>
                <td className="px-4 py-3 text-slate-400 text-xs">
                  {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
