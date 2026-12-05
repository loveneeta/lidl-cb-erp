import React, { useEffect, useState } from 'react';
import { Package, Plus, ArrowDownUp, History } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Material, MaterialLedgerItem, MaterialUnit } from '../types';

const UNITS: MaterialUnit[] = ['CFT', 'KG', 'SHEET', 'PIECE', 'LITER'];

export function MaterialsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('materials:manage');

  const [materials, setMaterials] = useState<Material[]>([]);
  const [selectedMaterial, setSelectedMaterial] = useState<Material | null>(null);
  const [ledger, setLedger] = useState<MaterialLedgerItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Create form
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Timber');
  const [unit, setUnit] = useState<MaterialUnit>('CFT');
  const [initialStock, setInitialStock] = useState(0);
  const [reorderLevel, setReorderLevel] = useState(10);
  const [unitCost, setUnitCost] = useState(0);

  // Movement form
  const [moveMaterialId, setMoveMaterialId] = useState('');
  const [moveType, setMoveType] = useState<
    'ISSUE_TO_PRODUCTION' | 'RETURN_FROM_PRODUCTION' | 'ADJUSTMENT'
  >('ISSUE_TO_PRODUCTION');
  const [moveQty, setMoveQty] = useState(1);
  const [moveNotes, setMoveNotes] = useState('');

  const loadMaterials = async () => {
    try {
      const data = await apiRequest<Material[]>('/api/materials');
      setMaterials(data);
      if (data.length > 0 && !moveMaterialId) {
        setMoveMaterialId(data[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load materials');
    }
  };

  useEffect(() => {
    void loadMaterials();
  }, []);

  const viewLedger = async (mat: Material) => {
    setSelectedMaterial(mat);
    try {
      const data = await apiRequest<MaterialLedgerItem[]>(`/api/materials/${mat.id}/ledger`);
      setLedger(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ledger');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/materials', {
        method: 'POST',
        body: JSON.stringify({
          code,
          name,
          category,
          unit,
          initialStock: Number(initialStock),
          reorderLevel: Number(reorderLevel),
          unitCost: Number(unitCost),
        }),
      });
      setCode('');
      setName('');
      setInitialStock(0);
      await loadMaterials();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create material');
    }
  };

  const handleMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveMaterialId) return;
    setError(null);
    try {
      await apiRequest(`/api/materials/${moveMaterialId}/movements`, {
        method: 'POST',
        body: JSON.stringify({
          type: moveType,
          quantity: Number(moveQty),
          notes: moveNotes || undefined,
        }),
      });
      setMoveNotes('');
      await loadMaterials();
      if (selectedMaterial?.id === moveMaterialId) {
        await viewLedger(selectedMaterial);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Movement failed');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Wood &amp; Raw Material Inventory</h1>
        <p className="text-sm text-slate-400 mt-1">
          Configurable material units (CFT, kg, sheets, pieces, liters) with strict no-negative-stock enforcement.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {canManage && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={handleCreate}
            className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Plus className="h-4 w-4 text-amber-400" />
              Add Raw Material
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                placeholder="Code (e.g. WOOD-TEAK-01)"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              />
              <input
                required
                placeholder="Material Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              />
              <input
                required
                placeholder="Category (e.g. Timber, Oil, Box)"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              />
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as MaterialUnit)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <label className="text-xs text-slate-400">
                Opening Stock
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={initialStock}
                  onChange={(e) => setInitialStock(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </label>
              <label className="text-xs text-slate-400">
                Reorder Level
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={reorderLevel}
                  onChange={(e) => setReorderLevel(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </label>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold cursor-pointer"
            >
              Create Material
            </button>
          </form>

          <form
            onSubmit={handleMovement}
            className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <ArrowDownUp className="h-4 w-4 text-sky-400" />
              Issue / Return / Adjust Stock
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={moveMaterialId}
                onChange={(e) => setMoveMaterialId(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} — {m.name} ({Number(m.currentStock)} {m.unit})
                  </option>
                ))}
              </select>
              <select
                value={moveType}
                onChange={(e) =>
                  setMoveType(
                    e.target.value as
                      | 'ISSUE_TO_PRODUCTION'
                      | 'RETURN_FROM_PRODUCTION'
                      | 'ADJUSTMENT'
                  )
                }
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              >
                <option value="ISSUE_TO_PRODUCTION">Issue to Production (-)</option>
                <option value="RETURN_FROM_PRODUCTION">Return from Production (+)</option>
                <option value="ADJUSTMENT">Stock Adjustment (+/-)</option>
              </select>
              <input
                type="number"
                step="0.01"
                required
                value={moveQty}
                onChange={(e) => setMoveQty(Number(e.target.value))}
                placeholder="Quantity"
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              />
              <input
                placeholder="Reference / Notes"
                value={moveNotes}
                onChange={(e) => setMoveNotes(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              disabled={!moveMaterialId}
              className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-sm font-semibold cursor-pointer"
            >
              Record Stock Movement
            </button>
          </form>
        </div>
      )}

      <div className="md:hidden space-y-2.5">
        {materials.map((m) => {
          const low = Number(m.currentStock) <= Number(m.reorderLevel);
          return (
            <div
              key={m.id}
              className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-amber-300">{m.code}</span>
                <span className={`text-xs font-bold ${low ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {Number(m.currentStock)} {m.unit}
                </span>
              </div>
              <div className="text-sm font-semibold text-white">{m.name}</div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  {m.category} · Reorder: {Number(m.reorderLevel)} {m.unit}
                </span>
                <button
                  type="button"
                  onClick={() => void viewLedger(m)}
                  className="text-sky-400 font-medium cursor-pointer"
                >
                  Ledger
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="hidden md:block rounded-xl bg-slate-900 border border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Material</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Current Stock</th>
              <th className="px-4 py-3">Reorder Level</th>
              <th className="px-4 py-3">Ledger</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {materials.map((m) => {
              const low = Number(m.currentStock) <= Number(m.reorderLevel);
              return (
                <tr key={m.id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-3 font-mono text-xs text-amber-300">{m.code}</td>
                  <td className="px-4 py-3 font-medium text-white flex items-center gap-2">
                    <Package className="h-4 w-4 text-slate-500" />
                    {m.name}
                  </td>
                  <td className="px-4 py-3 text-slate-400">{m.category}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`font-semibold ${low ? 'text-rose-400' : 'text-emerald-400'}`}
                    >
                      {Number(m.currentStock)} {m.unit}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-400">
                    {Number(m.reorderLevel)} {m.unit}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => void viewLedger(m)}
                      className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline cursor-pointer"
                    >
                      <History className="h-3.5 w-3.5" /> View Ledger
                    </button>
                  </td>
                </tr>
              );
            })}
            {materials.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No materials created yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selectedMaterial && (
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">
              Ledger History: {selectedMaterial.code} — {selectedMaterial.name}
            </h2>
            <button
              onClick={() => setSelectedMaterial(null)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="space-y-2 text-xs">
            {ledger.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between rounded-lg bg-slate-950/70 px-3 py-2 border border-slate-800"
              >
                <div>
                  <span className="font-mono text-amber-300">{entry.type}</span>
                  {entry.notes && <span className="text-slate-400 ml-2">· {entry.notes}</span>}
                </div>
                <div className="flex items-center gap-4">
                  <span
                    className={
                      Number(entry.quantity) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }
                  >
                    {Number(entry.quantity) >= 0 ? '+' : ''}
                    {Number(entry.quantity)} {selectedMaterial.unit}
                  </span>
                  <span className="text-slate-300">
                    Bal: {Number(entry.balanceAfter)} {selectedMaterial.unit}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
