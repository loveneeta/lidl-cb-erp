import React, { useEffect, useState } from 'react';
import { Warehouse, Send, RotateCcw } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Product } from '../types';

interface StoreResponse {
  stocks: Array<{
    id: string;
    productId: string;
    quantityOnHand: number;
    product: { id: string; code: string; name: string; category: string };
  }>;
  ledger: Array<{
    id: string;
    type: string;
    quantity: number;
    balanceAfter: number;
    referenceId: string | null;
    notes: string | null;
    createdAt: string;
    product: { code: string; name: string };
  }>;
  dispatches: Array<{
    id: string;
    dispatchNumber: string;
    customerName: string;
    quantity: number;
    dispatchedAt: string;
    product: { code: string; name: string };
  }>;
}

export function CentralStorePage() {
  const { hasPermission } = useAuth();
  const canDispatch = hasPermission('dispatch:manage');
  const canManageStore = hasPermission('store:manage');

  const [store, setStore] = useState<StoreResponse | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [productId, setProductId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [dispatchQty, setDispatchQty] = useState(10);

  const [adjProductId, setAdjProductId] = useState('');
  const [adjType, setAdjType] = useState<'RETURN' | 'ADJUSTMENT'>('RETURN');
  const [adjDelta, setAdjDelta] = useState(1);
  const [adjNotes, setAdjNotes] = useState('');

  const loadAll = async () => {
    try {
      const [s, p] = await Promise.all([
        apiRequest<StoreResponse>('/api/store'),
        apiRequest<Product[]>('/api/products'),
      ]);
      setStore(s);
      setProducts(p);
      if (p.length > 0 && !productId) {
        setProductId(p[0].id);
        setAdjProductId(p[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load central store');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/store/dispatches', {
        method: 'POST',
        body: JSON.stringify({
          productId,
          customerName,
          quantity: Number(dispatchQty),
        }),
      });
      setCustomerName('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dispatch failed');
    }
  };

  const handleAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/store/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          productId: adjProductId,
          type: adjType,
          quantityDelta: Number(adjDelta),
          notes: adjNotes,
        }),
      });
      setAdjNotes('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adjustment failed');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Warehouse className="h-6 w-6 text-emerald-400" />
          Central Finished-Goods Store &amp; Dispatch
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Stock is calculated strictly from confirmed receipts, customer dispatches, returns, and approved adjustments.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {(canDispatch || canManageStore) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {canDispatch && (
            <form
              onSubmit={handleDispatch}
              className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Send className="h-4 w-4 text-amber-400" />
                Dispatch to Customer
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code}
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Customer Name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <input
                  type="number"
                  min={1}
                  required
                  value={dispatchQty}
                  onChange={(e) => setDispatchQty(Number(e.target.value))}
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                disabled={!productId}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Confirm Customer Dispatch
              </button>
            </form>
          )}

          {canManageStore && (
            <form
              onSubmit={handleAdjustment}
              className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <RotateCcw className="h-4 w-4 text-sky-400" />
                Returns &amp; Approved Store Adjustments
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={adjProductId}
                  onChange={(e) => setAdjProductId(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code}
                    </option>
                  ))}
                </select>
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value as 'RETURN' | 'ADJUSTMENT')}
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value="RETURN">Customer Return (+)</option>
                  <option value="ADJUSTMENT">Approved Adjustment (+/-)</option>
                </select>
                <input
                  type="number"
                  required
                  value={adjDelta}
                  onChange={(e) => setAdjDelta(Number(e.target.value))}
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
              <input
                required
                placeholder="Reason / Approval Reference"
                value={adjNotes}
                onChange={(e) => setAdjNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
              />
              <button
                type="submit"
                disabled={!adjProductId}
                className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Post Store Entry
              </button>
            </form>
          )}
        </div>
      )}

      {store && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 text-sm font-semibold text-white">
              Confirmed Store Stock
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/60 uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5">On Hand</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {store.stocks.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-mono text-amber-300">{s.product.code}</td>
                    <td className="px-4 py-2.5 text-white">{s.product.name}</td>
                    <td className="px-4 py-2.5 font-bold text-emerald-400">
                      {s.quantityOnHand} pcs
                    </td>
                  </tr>
                ))}
                {store.stocks.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-5 text-center text-slate-500">
                      No finished goods in central store yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 text-sm font-semibold text-white">
              Recent Store Ledger
            </div>
            <div className="divide-y divide-slate-800 text-xs">
              {store.ledger.slice(0, 10).map((l) => (
                <div key={l.id} className="px-4 py-2.5 flex justify-between items-center">
                  <div>
                    <span className="font-mono text-amber-300">{l.type}</span> ·{' '}
                    <span className="text-white">{l.product.code}</span>
                    {l.notes && <span className="text-slate-400 ml-2">({l.notes})</span>}
                  </div>
                  <div className="text-right">
                    <span className={l.quantity >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {l.quantity >= 0 ? '+' : ''}
                      {l.quantity}
                    </span>{' '}
                    <span className="text-slate-400 ml-2">Bal: {l.balanceAfter}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
