import request from 'supertest';
import { describe, expect, it, beforeAll } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();

describe('Phase 4 — Admin-Controlled Transfers, Partial, Rejection, Discrepancy & Duplicate Prevention', () => {
  let adminToken = '';
  let supervisorToken = '';
  let cncDeptId = '';
  let sandingDeptId = '';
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

    const mRes = await request(app)
      .post(`/api/departments/${cncDeptId}/machines`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `P4-M-${suffix}`, name: 'CNC P4', dailyCapacityPieces: 100 });
    const machineId = mRes.body.data.id;

    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `P4-PROD-${suffix}`, name: 'Phase 4 Bench', category: 'Benches' });

    const ordRes = await request(app)
      .post('/api/production/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        orderNumber: `P4-ORD-${suffix}`,
        productId: prodRes.body.data.id,
        totalQuantity: 200,
        targetDeliveryDate: '2026-12-30',
      });

    const batchRes = await request(app)
      .post(`/api/production/orders/${ordRes.body.data.id}/batches`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        batchNumber: `P4-B-${suffix}`,
        plannedQuantity: 200,
        initialStageCode: 'CNC',
      });
    batchId = batchRes.body.data.id;

    await request(app)
      .post(`/api/production/batches/${batchId}/log`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        departmentId: cncDeptId,
        machineId,
        completedQty: 100,
        rejectedQty: 0,
        reworkQty: 0,
        processingMinutes: 300,
      });
  });

  it('prevents duplicate transfer requests via idempotencyKey and blocks non-admin approval', async () => {
    const key = `idem-${suffix}-1`;
    const req1 = await request(app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        batchId,
        fromDepartmentId: cncDeptId,
        toDepartmentId: sandingDeptId,
        requestedQty: 40,
        idempotencyKey: key,
      });
    expect(req1.status).toBe(201);
    const trfId = req1.body.data.id;

    const dup = await request(app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        batchId,
        fromDepartmentId: cncDeptId,
        toDepartmentId: sandingDeptId,
        requestedQty: 40,
        idempotencyKey: key,
      });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_TRANSFER_REQUEST');

    // Supervisor cannot self-approve
    const supApprove = await request(app)
      .post(`/api/transfers/${trfId}/approve`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({});
    expect(supApprove.status).toBe(403);

    // Admin rejects -> restores 40 eligible back to CNC (100 total eligible)
    const rejRes = await request(app)
      .post(`/api/transfers/${trfId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ rejectionReason: 'Hold for QC check' });
    expect(rejRes.status).toBe(200);
    expect(rejRes.body.data.status).toBe('REJECTED');
  });

  it('supports partial admin approval and flags quantity discrepancies on receipt', async () => {
    const reqRes = await request(app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        batchId,
        fromDepartmentId: cncDeptId,
        toDepartmentId: sandingDeptId,
        requestedQty: 80,
      });
    expect(reqRes.status).toBe(201);
    const trfId = reqRes.body.data.id;

    // Admin approves 70 of 80
    const appRes = await request(app)
      .post(`/api/transfers/${trfId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ approvedQty: 70 });
    expect(appRes.status).toBe(200);
    expect(appRes.body.data.status).toBe('APPROVED_IN_TRANSIT');
    expect(appRes.body.data.approvedQty).toBe(70);

    // Receiving department confirms 68 received (2 discrepancy)
    const recRes = await request(app)
      .post(`/api/transfers/${trfId}/receive`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ receivedQty: 68 });
    expect(recRes.status).toBe(200);
    expect(recRes.body.data.status).toBe('DISCREPANCY_FLAGGED');
    expect(recRes.body.data.discrepancyQty).toBe(2);

    // Verify Sanding WIP is now 68
    const sandingQueue = await request(app)
      .get(`/api/production/departments/${sandingDeptId}/queue`)
      .set('Authorization', `Bearer ${adminToken}`);
    const state = (sandingQueue.body.data.stageStates as Array<{ batchId: string; availableWip: number }>).find(
      (s) => s.batchId === batchId
    );
    expect(state?.availableWip).toBe(68);
  });
});
