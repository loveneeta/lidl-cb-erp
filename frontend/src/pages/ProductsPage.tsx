import React, { useEffect, useState } from 'react';
import { Box, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Department, Material, Product } from '../types';

interface BomDraft {
  materialId: string;
  quantityPerPiece: number;
  expectedWastagePct: number;
}

export function ProductsPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('products:write');

  const [products, setProducts] = useState<Product[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Wooden Furniture');
  const [materialSpecs, setMaterialSpecs] = useState('');
  const [qualitySpecs, setQualitySpecs] = useState('');
  const [bomDrafts, setBomDrafts] = useState<BomDraft[]>([]);

  const loadAll = async () => {
    try {
      const [p, m, d] = await Promise.all([
        apiRequest<Product[]>('/api/products'),
        apiRequest<Material[]>('/api/materials'),
        apiRequest<Department[]>('/api/departments'),
      ]);
      setProducts(p);
      setMaterials(m);
      setDepartments(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load products');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const addBomRow = () => {
    if (materials.length === 0) return;
    setBomDrafts([
      ...bomDrafts,
      { materialId: materials[0].id, quantityPerPiece: 0.5, expectedWastagePct: 5 },
    ]);
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          code,
          name,
          category,
          materialSpecs: materialSpecs || undefined,
          qualitySpecs: qualitySpecs || undefined,
          bomItems: bomDrafts.map((b) => ({
            materialId: b.materialId,
            quantityPerPiece: Number(b.quantityPerPiece),
            expectedWastagePct: Number(b.expectedWastagePct),
          })),
        }),
      });
      setCode('');
      setName('');
      setMaterialSpecs('');
      setQualitySpecs('');
      setBomDrafts([]);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create product');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Product Master &amp; Bill of Materials</h1>
        <p className="text-sm text-slate-400 mt-1">
          Manual V1 product catalog with BOM consumption per piece, expected wastage, and configurable stage routes.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {canWrite && (
        <form
          onSubmit={handleCreateProduct}
          className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Plus className="h-4 w-4 text-amber-400" />
            Create Product &amp; BOM
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              required
              placeholder="Product Code (e.g. CHAIR-OAK-01)"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            />
            <input
              required
              placeholder="Product Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            />
            <input
              required
              placeholder="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            />
            <input
              placeholder="Material Specifications"
              value={materialSpecs}
              onChange={(e) => setMaterialSpecs(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white md:col-span-2"
            />
            <input
              placeholder="Quality Specifications"
              value={qualitySpecs}
              onChange={(e) => setQualitySpecs(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Bill of Materials ({bomDrafts.length})
              </span>
              <button
                type="button"
                onClick={addBomRow}
                disabled={materials.length === 0}
                className="text-xs text-amber-400 hover:underline cursor-pointer disabled:opacity-50"
              >
                + Add Material Row
              </button>
            </div>
            {bomDrafts.map((row, idx) => (
              <div key={idx} className="grid grid-cols-4 gap-2 items-center">
                <select
                  value={row.materialId}
                  onChange={(e) => {
                    const copy = [...bomDrafts];
                    copy[idx].materialId = e.target.value;
                    setBomDrafts(copy);
                  }}
                  className="col-span-2 px-3 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {m.name} ({m.unit})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.001"
                  min={0.001}
                  value={row.quantityPerPiece}
                  onChange={(e) => {
                    const copy = [...bomDrafts];
                    copy[idx].quantityPerPiece = Number(e.target.value);
                    setBomDrafts(copy);
                  }}
                  placeholder="Qty/pc"
                  className="px-3 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={100}
                    value={row.expectedWastagePct}
                    onChange={(e) => {
                      const copy = [...bomDrafts];
                      copy[idx].expectedWastagePct = Number(e.target.value);
                      setBomDrafts(copy);
                    }}
                    placeholder="Wastage %"
                    className="w-full px-3 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setBomDrafts(bomDrafts.filter((_, i) => i !== idx))}
                    className="text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold cursor-pointer"
          >
            Create Product ({departments.length}-Stage Route)
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {products.map((p) => (
          <div
            key={p.id}
            className="rounded-xl bg-slate-900 border border-slate-800 p-5 space-y-3"
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-mono text-amber-300">{p.code}</div>
                <h2 className="text-base font-semibold text-white flex items-center gap-2 mt-1">
                  <Box className="h-4 w-4 text-slate-400" />
                  {p.name}
                </h2>
                <div className="text-xs text-slate-400">{p.category}</div>
              </div>
              <span className="px-2 py-0.5 rounded text-xs bg-slate-800 text-slate-300">
                {p.routeSteps.length} Stages
              </span>
            </div>

            {p.bomItems.length > 0 && (
              <div className="pt-2 border-t border-slate-800 space-y-1 text-xs">
                <div className="text-slate-400 font-medium">BOM per Piece:</div>
                {p.bomItems.map((b) => (
                  <div key={b.id} className="flex justify-between text-slate-300">
                    <span>
                      {b.material.code} — {b.material.name}
                    </span>
                    <span>
                      {Number(b.quantityPerPiece)} {b.material.unit} (+{Number(b.expectedWastagePct)}% waste)
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-slate-800 flex flex-wrap gap-1">
              {p.routeSteps.map((s) => (
                <span
                  key={s.id}
                  className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-slate-300"
                >
                  {s.stepOrder}.{s.department.code}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
