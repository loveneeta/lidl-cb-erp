import React, { useEffect, useState } from 'react';
import { ClipboardList, Plus, Layers } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Product, ProductionOrder } from '../types';

export function ProductionOrdersPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('orders:write');

  const [orders, setOrders] = useState<ProductionOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [orderNumber, setOrderNumber] = useState('');
  const [productId, setProductId] = useState('');
  const [totalQuantity, setTotalQuantity] = useState(500);
  const [targetDeliveryDate, setTargetDeliveryDate] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );
  const [initialBatchNumber, setInitialBatchNumber] = useState('');

  const loadAll = async () => {
    try {
      const [o, p] = await Promise.all([
        apiRequest<ProductionOrder[]>('/api/production/orders'),
        apiRequest<Product[]>('/api/products'),
      ]);
      setOrders(o);
      setProducts(p);
      if (p.length > 0 && !productId) setProductId(p[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load orders');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/production/orders', {
        method: 'POST',
        body: JSON.stringify({
          orderNumber,
          productId,
          totalQuantity: Number(totalQuantity),
          targetDeliveryDate,
          initialBatchNumber: initialBatchNumber || undefined,
        }),
      });
      setOrderNumber('');
      setInitialBatchNumber('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create order');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Production Orders &amp; Batches</h1>
        <p className="text-sm text-slate-400 mt-1">
          Create production orders, release batches into the manufacturing route, and track stage-wise WIP.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {canWrite && (
        <form
          onSubmit={handleCreateOrder}
          className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Plus className="h-4 w-4 text-amber-400" />
            Create Production Order
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <input
              required
              placeholder="Order # (ORD-2026-01)"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            />
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              required
              value={totalQuantity}
              onChange={(e) => setTotalQuantity(Number(e.target.value))}
              placeholder="Quantity (pcs)"
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            />
            <input
              type="date"
              required
              value={targetDeliveryDate}
              onChange={(e) => setTargetDeliveryDate(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            />
            <input
              placeholder="Initial Batch # (optional)"
              value={initialBatchNumber}
              onChange={(e) => setInitialBatchNumber(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            disabled={!productId}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-sm font-semibold cursor-pointer"
          >
            Create Order
          </button>
        </form>
      )}

      <div className="space-y-4">
        {orders.map((order) => (
          <div
            key={order.id}
            className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <ClipboardList className="h-5 w-5 text-amber-400" />
                <div>
                  <div className="font-mono text-sm font-bold text-white">
                    {order.orderNumber} · {order.product.code}
                  </div>
                  <div className="text-xs text-slate-400">
                    {order.product.name} · Target: {order.totalQuantity} pcs · Due:{' '}
                    {new Date(order.targetDeliveryDate).toLocaleDateString()}
                  </div>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded text-xs font-semibold bg-slate-800 text-amber-300 border border-slate-700">
                {order.status}
              </span>
            </div>

            <div className="space-y-3">
              {order.batches.map((batch) => (
                <div
                  key={batch.id}
                  className="rounded-lg bg-slate-950/70 border border-slate-800 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-semibold text-white">
                      <Layers className="h-4 w-4 text-sky-400" />
                      Batch {batch.batchNumber} ({batch.plannedQuantity} pcs)
                    </div>
                    <span className="text-slate-400">
                      Current: <strong className="text-amber-300">{batch.currentStageCode}</strong> ·{' '}
                      {batch.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {batch.stageStates
                      .slice()
                      .sort((a, b) => a.department.sequenceOrder - b.department.sequenceOrder)
                      .map((st) => (
                        <div
                          key={st.id}
                          className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-[11px]"
                        >
                          <div className="font-mono text-slate-300">{st.department.code}</div>
                          <div className="text-slate-400">
                            WIP:{st.availableWip} · Done:{st.completedQty}
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              ))}
              {order.batches.length === 0 && (
                <div className="text-xs text-slate-500">No batches released yet.</div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
