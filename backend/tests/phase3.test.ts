import request from 'supertest';
import { describe, expect, it, beforeAll } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();

describe('Phase 3 — Production Orders, Batches & Department Process Logging', () => {
  let adminToken = '';
  let supervisorToken = '';
  let cncDeptId = '';
  let sandingDeptId = '';
  let machineId = '';
  let productId = '';
  let orderId = '';
  let batchId = '';
  const suffix = Date.now().toString().slice(-6);

  beforeAll(async () => {
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@lidlcb.com', password: 'Admin@12345' });
    adminToken = adminRes.body.data.accessToken;

    const supRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cnc@lidlcb.com', password: 'Supervisor@12345' });
    supervisorToken = supRes.body.data.accessToken;

    const deptRes = await request(app)
      .get('/api/departments')
      .set('Authorization', `Bearer ${adminToken}`);
    const depts = deptRes.body.data as Array<{ id: string; code: string }>;
    cncDeptId = depts.find((d) => d.code === 'CNC')!.id;
    sandingDeptId = depts.find((d) => d.code === 'SANDING')!.id;

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `P3-TABLE-${suffix}`,
        name: 'Phase 3 Oak Side Table',
        category: 'Tables',
      });
    productId = prodRes.body.data.id;
  });

  it('registers a CNC machine and creates an order + 500-pc batch at CNC', async () => {
    const mRes = await request(app)
      .post(`/api/departments/${cncDeptId}/machines`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `CNC-M-${suffix}`,
        name: '5-Axis CNC Router',
        dailyCapacityPieces: 100,
      });
    expect(mRes.status).toBe(201);
    machineId = mRes.body.data.id;

    const ordRes = await request(app)
      .post('/api/production/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        orderNumber: `ORD-${suffix}`,
        productId,
        totalQuantity: 500,
        targetDeliveryDate: '2026-12-25',
      });
    expect(ordRes.status).toBe(201);
    orderId = ordRes.body.data.id;

    const batchRes = await request(app)
      .post(`/api/production/orders/${orderId}/batches`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        batchNumber: `B-${suffix}-1`,
        plannedQuantity: 500,
        initialStageCode: 'CNC',
      });
    expect(batchRes.status).toBe(201);
    batchId = batchRes.body.data.id;
  });

  it('enforces machine assignment at CNC and logs 100 completed pieces without auto-moving to Sanding', async () => {
    const noMachineRes = await request(app)
      .post(`/api/production/batches/${batchId}/log`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        departmentId: cncDeptId,
        completedQty: 100,
        rejectedQty: 0,
        reworkQty: 0,
        processingMinutes: 480,
      });
    expect(noMachineRes.status).toBe(400);
    expect(noMachineRes.body.error.code).toBe('MACHINE_REQUIRED');

    const logRes = await request(app)
      .post(`/api/production/batches/${batchId}/log`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        departmentId: cncDeptId,
        machineId,
        completedQty: 100,
        rejectedQty: 0,
        reworkQty: 0,
        processingMinutes: 480,
        notes: 'Day 1 CNC shift output',
      });
    expect(logRes.status).toBe(201);
    expect(logRes.body.data.stageState.availableWip).toBe(400);
    expect(logRes.body.data.stageState.completedQty).toBe(100);
    expect(logRes.body.data.stageState.eligibleForTransferQty).toBe(100);

    // Sanding must still have 0 WIP until admin-approved transfer
    const sandingQueue = await request(app)
      .get(`/api/production/departments/${sandingDeptId}/queue`)
      .set('Authorization', `Bearer ${adminToken}`);
    const sandingState = (sandingQueue.body.data.stageStates as Array<{ batchId: string; availableWip: number }>).find(
      (s) => s.batchId === batchId
    );
    expect(sandingState?.availableWip).toBe(0);
  });

  it('blocks logging more than available WIP (negative WIP prevention)', async () => {
    const res = await request(app)
      .post(`/api/production/batches/${batchId}/log`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        departmentId: cncDeptId,
        machineId,
        completedQty: 401,
        rejectedQty: 0,
        reworkQty: 0,
        processingMinutes: 60,
      });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_WIP');
  });
});
