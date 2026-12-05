import React, { useEffect, useState } from 'react';
import { Truck, FileSpreadsheet, PackageCheck } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Material, PurchaseOrder, Supplier } from '../types';

export function ProcurementPage() {
  const { hasPermission } = useAuth();
  const canProcure = hasPermission('procurement:manage');
  const canReceive = hasPermission('materials:manage');

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [pos, setPos] = useState<PurchaseOrder[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Supplier form
  const [supCode, setSupCode] = useState('');
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');

  // PO form
  const [poNumber, setPoNumber] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [orderedQty, setOrderedQty] = useState(100);
  const [unitPrice, setUnitPrice] = useState(25);

  const loadAll = async () => {
    try {
      const [s, m, p] = await Promise.all([
        apiRequest<Supplier[]>('/api/procurement/suppliers'),
        apiRequest<Material[]>('/api/materials'),
        apiRequest<PurchaseOrder[]>('/api/procurement/purchase-orders'),
      ]);
      setSuppliers(s);
      setMaterials(m);
      setPos(p);
      if (s.length > 0 && !supplierId) setSupplierId(s[0].id);
      if (m.length > 0 && !materialId) setMaterialId(m[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load procurement data');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const createSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/procurement/suppliers', {
        method: 'POST',
        body: JSON.stringify({ code: supCode, name: supName, phone: supPhone }),
      });
      setSupCode('');
      setSupName('');
      setSupPhone('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create supplier');
    }
  };

  const createPo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/procurement/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          poNumber,
          supplierId,
          items: [
            {
              materialId,
              orderedQty: Number(orderedQty),
              unitPrice: Number(unitPrice),
            },
          ],
        }),
      });
      setPoNumber('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create PO');
    }
  };

  const receiveFullItem = async (poId: string, poItemId: string, remaining: number) => {
    setError(null);
    try {
      await apiRequest(`/api/procurement/purchase-orders/${poId}/receive`, {
        method: 'POST',
        body: JSON.stringify({
          items: [{ poItemId, receiveQty: remaining }],
        }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to receive PO items');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Wood Procurement &amp; Purchase Orders</h1>
        <p className="text-sm text-slate-400 mt-1">
          Manage timber/material suppliers, purchase orders, and atomic goods receipts into inventory.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {canProcure && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={createSupplier}
            className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Truck className="h-4 w-4 text-amber-400" />
              Register Supplier
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                required
                placeholder="Code (SUP-01)"
                value={supCode}
                onChange={(e) => setSupCode(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              />
              <input
                required
                placeholder="Supplier Name"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              />
              <input
                placeholder="Phone"
                value={supPhone}
                onChange={(e) => setSupPhone(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold cursor-pointer"
            >
              Add Supplier
            </button>
          </form>

          <form
            onSubmit={createPo}
            className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
              Create Purchase Order
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="PO Number (PO-2026-001)"
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              />
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
              <select
                value={materialId}
                onChange={(e) => setMaterialId(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} ({m.unit})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  required
                  value={orderedQty}
                  onChange={(e) => setOrderedQty(Number(e.target.value))}
                  placeholder="Qty"
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(Number(e.target.value))}
                  placeholder="Unit Price"
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={!supplierId || !materialId}
              className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-sm font-semibold cursor-pointer"
            >
              Issue PO
            </button>
          </form>
        </div>
      )}

      <div className="space-y-3">
        {pos.map((po) => (
          <div
            key={po.id}
            className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-sm font-bold text-amber-300">{po.poNumber}</span>
                <span className="text-sm text-slate-300 ml-3">
                  {po.supplier.name} ({po.supplier.code})
                </span>
              </div>
              <span className="px-2.5 py-0.5 rounded text-xs font-semibold bg-slate-800 text-slate-200 border border-slate-700">
                {po.status}
              </span>
            </div>

            <div className="space-y-2">
              {po.items.map((item) => {
                const remaining = Number(item.orderedQty) - Number(item.receivedQty);
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950/70 px-3 py-2 text-xs border border-slate-800"
                  >
                    <div>
                      <span className="font-medium text-white">
                        {item.material.code} — {item.material.name}
                      </span>
                      <span className="text-slate-400 ml-3">
                        Ordered: {Number(item.orderedQty)} {item.material.unit} · Received:{' '}
                        {Number(item.receivedQty)} {item.material.unit}
                      </span>
                    </div>
                    {canReceive && remaining > 0 && po.status !== 'CANCELLED' && (
                      <button
                        onClick={() => void receiveFullItem(po.id, item.id, remaining)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 cursor-pointer"
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        Receive Remaining ({remaining} {item.material.unit})
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
