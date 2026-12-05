import request from 'supertest';
import { describe, expect, it, beforeAll } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();

describe('Phase 6 — Quality Control, Central Store & Dispatch', () => {
  let adminToken = '';
  let readyDeptId = '';
  let storeDeptId = '';
  let sandingDeptId = '';
  let checkingDeptId = '';
  let productId = '';
  let batchId = '';
  const suffix = Date.now().toString().slice(-6);

  beforeAll(async () => {
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@lidlcb.com', password: 'Admin@12345' });
    adminToken = adminRes.body.data.accessToken;

    const deptRes = await request(app)
      .get('/api/departments')
      .set('Authorization', `Bearer ${adminToken}`);
    const depts = deptRes.body.data as Array<{ id: string; code: string }>;
    sandingDeptId = depts.find((d) => d.code === 'SANDING')!.id;
    checkingDeptId = depts.find((d) => d.code === 'CHECKING')!.id;
    readyDeptId = depts.find((d) => d.code === 'READY_TO_DISPATCH')!.id;
    storeDeptId = depts.find((d) => d.code === 'TOTAL_IN_STORE')!.id;

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `P6-CAB-${suffix}`,
        name: 'Phase 6 Teak Cabinet',
        category: 'Cabinets',
        routeSteps: [
          { departmentId: sandingDeptId, stepOrder: 1 },
          { departmentId: checkingDeptId, stepOrder: 2 },
          { departmentId: readyDeptId, stepOrder: 3 },
          { departmentId: storeDeptId, stepOrder: 4 },
        ],
      });
    productId = prodRes.body.data.id;

    const ordRes = await request(app)
      .post('/api/production/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        orderNumber: `P6-ORD-${suffix}`,
        productId,
        totalQuantity: 50,
        targetDeliveryDate: '2026-12-30',
      });

    const batchRes = await request(app)
      .post(`/api/production/orders/${ordRes.body.data.id}/batches`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        batchNumber: `P6-B-${suffix}`,
        plannedQuantity: 50,
        initialStageCode: 'READY_TO_DISPATCH',
      });
    batchId = batchRes.body.data.id;

    // Complete 30 pcs at READY_TO_DISPATCH
    await request(app)
      .post(`/api/production/batches/${batchId}/log`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        departmentId: readyDeptId,
        completedQty: 30,
        rejectedQty: 0,
        reworkQty: 0,
        processingMinutes: 60,
      });
  });

  it('credits CentralStoreStock when transfer to TOTAL_IN_STORE is confirmed', async () => {
    const reqRes = await request(app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        batchId,
        fromDepartmentId: readyDeptId,
        toDepartmentId: storeDeptId,
        requestedQty: 30,
      });
    expect(reqRes.status).toBe(201);

    await request(app)
      .post(`/api/transfers/${reqRes.body.data.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});

    const recRes = await request(app)
      .post(`/api/transfers/${reqRes.body.data.id}/receive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ receivedQty: 30 });
    expect(recRes.status).toBe(200);

    const storeRes = await request(app)
      .get('/api/store')
      .set('Authorization', `Bearer ${adminToken}`);
    const stock = (storeRes.body.data.stocks as Array<{ productId: string; quantityOnHand: number }>).find(
      (s) => s.productId === productId
    );
    expect(stock?.quantityOnHand).toBe(30);
  });

  it('dispatches from central store, blocks negative store stock, and processes customer return', async () => {
    // Over-dispatch blocked
    const badDispatch = await request(app)
      .post('/api/store/dispatches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        productId,
        customerName: 'LIDL EU Retail',
        quantity: 35,
      });
    expect(badDispatch.status).toBe(409);
    expect(badDispatch.body.error.code).toBe('NEGATIVE_STORE_STOCK_FORBIDDEN');

    // Valid dispatch of 20
    const goodDispatch = await request(app)
      .post('/api/store/dispatches')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        productId,
        customerName: 'LIDL EU Retail',
        quantity: 20,
      });
    expect(goodDispatch.status).toBe(201);
    expect(goodDispatch.body.data.stock.quantityOnHand).toBe(10);

    // Return of 2
    const retRes = await request(app)
      .post('/api/store/adjustments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        productId,
        type: 'RETURN',
        quantityDelta: 2,
        notes: 'Minor packaging return',
      });
    expect(retRes.status).toBe(201);
    expect(retRes.body.data.stock.quantityOnHand).toBe(12);
  });

  it('records QC inspection and routes rework to target department', async () => {
    const qcRes = await request(app)
      .post('/api/qc/inspections')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        batchId,
        departmentId: checkingDeptId,
        inspectedQty: 10,
        passedQty: 7,
        rejectedQty: 1,
        reworkQty: 2,
        reworkTargetDepartmentId: sandingDeptId,
        defectNotes: 'Rough edge on 2 pcs',
      });
    expect(qcRes.status).toBe(201);
    expect(qcRes.body.data.reworkQty).toBe(2);
  });
});
