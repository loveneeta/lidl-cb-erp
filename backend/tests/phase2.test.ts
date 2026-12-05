import request from 'supertest';
import { describe, expect, it, beforeAll } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();

describe('Phase 2 — Materials, Wood Procurement, Product Master & BOM', () => {
  let adminToken = '';
  let supervisorToken = '';
  const suffix = Date.now().toString().slice(-6);
  let materialId = '';
  let supplierId = '';
  let poId = '';
  let poItemId = '';
  let productId = '';

  beforeAll(async () => {
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@lidlcb.com', password: 'Admin@12345' });
    adminToken = adminRes.body.data.accessToken;

    const supRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cnc@lidlcb.com', password: 'Supervisor@12345' });
    supervisorToken = supRes.body.data.accessToken;
  });

  it('creates a raw material with CFT unit and opening stock', async () => {
    const res = await request(app)
      .post('/api/materials')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `TEAK-${suffix}`,
        name: 'Seasoned Teak Timber',
        category: 'Timber',
        unit: 'CFT',
        initialStock: 50,
        reorderLevel: 15,
        unitCost: 45,
      });
    expect(res.status).toBe(201);
    expect(res.body.data.unit).toBe('CFT');
    expect(Number(res.body.data.currentStock)).toBe(50);
    materialId = res.body.data.id;
  });

  it('blocks negative inventory when issuing more than available stock', async () => {
    const res = await request(app)
      .post(`/api/materials/${materialId}/movements`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: 'ISSUE_TO_PRODUCTION',
        quantity: 60,
        notes: 'Attempt over-issue',
      });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NEGATIVE_STOCK_FORBIDDEN');
  });

  it('issues material to production and returns unused material atomically', async () => {
    const issueRes = await request(app)
      .post(`/api/materials/${materialId}/movements`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: 'ISSUE_TO_PRODUCTION',
        quantity: 20,
        notes: 'Batch 1 wood issue',
      });
    expect(issueRes.status).toBe(201);
    expect(Number(issueRes.body.data.material.currentStock)).toBe(30);

    const returnRes = await request(app)
      .post(`/api/materials/${materialId}/movements`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: 'RETURN_FROM_PRODUCTION',
        quantity: 5,
        notes: 'Unused offcuts returned',
      });
    expect(returnRes.status).toBe(201);
    expect(Number(returnRes.body.data.material.currentStock)).toBe(35);
  });

  it('registers supplier, creates PO, and receives goods into stock', async () => {
    const supRes = await request(app)
      .post('/api/procurement/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `SUP-${suffix}`,
        name: 'Malabar Timber Co',
        phone: '+91-9876543210',
      });
    expect(supRes.status).toBe(201);
    supplierId = supRes.body.data.id;

    const poRes = await request(app)
      .post('/api/procurement/purchase-orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        poNumber: `PO-${suffix}`,
        supplierId,
        items: [{ materialId, orderedQty: 100, unitPrice: 42 }],
      });
    expect(poRes.status).toBe(201);
    expect(poRes.body.data.status).toBe('ORDERED');
    poId = poRes.body.data.id;
    poItemId = poRes.body.data.items[0].id;

    const recRes = await request(app)
      .post(`/api/procurement/purchase-orders/${poId}/receive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [{ poItemId, receiveQty: 40 }],
      });
    expect(recRes.status).toBe(200);
    expect(recRes.body.data.status).toBe('PARTIAL');

    const matRes = await request(app)
      .get(`/api/materials/${materialId}/ledger`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(matRes.status).toBe(200);
    expect(Number(matRes.body.data[0].balanceAfter)).toBe(75); // 35 + 40
  });

  it('creates a product with BOM and default 11-stage route, and enforces RBAC for SUPERVISOR', async () => {
    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `CHAIR-${suffix}`,
        name: 'Handcrafted Teak Dining Chair',
        category: 'Chairs',
        materialSpecs: 'Kiln-dried Grade A Teak',
        qualitySpecs: 'Moisture < 12%, 240-grit finish',
        bomItems: [{ materialId, quantityPerPiece: 0.75, expectedWastagePct: 8 }],
      });
    expect(prodRes.status).toBe(201);
    expect(prodRes.body.data.bomItems).toHaveLength(1);
    expect(prodRes.body.data.routeSteps).toHaveLength(11);
    productId = prodRes.body.data.id;

    const forbiddenRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        code: `FORBIDDEN-${suffix}`,
        name: 'Should Fail',
        category: 'Chairs',
      });
    expect(forbiddenRes.status).toBe(403);
    expect(productId).toBeTruthy();
  });
});
