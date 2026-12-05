import request from 'supertest';
import { describe, expect, it, beforeAll } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();

describe('Phase 5 — Estimation Engine & Predictive Next-Step Acceptance Test', () => {
  let adminToken = '';
  let supervisorToken = '';
  let cncDeptId = '';
  let sandingDeptId = '';
  let checkingDeptId = '';
  let oilingDeptId = '';
  let machineId = '';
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
    checkingDeptId = depts.find((d) => d.code === 'CHECKING')!.id;
    oilingDeptId = depts.find((d) => d.code === 'OILING')!.id;

    const mRes = await request(app)
      .post(`/api/departments/${cncDeptId}/machines`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `P5-M-${suffix}`, name: 'CNC Acceptance', dailyCapacityPieces: 100 });
    machineId = mRes.body.data.id;

    // Create material for BOM estimation
    const matRes = await request(app)
      .post('/api/materials')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `P5-WOOD-${suffix}`,
        name: 'Oak Lumber',
        category: 'Timber',
        unit: 'CFT',
        initialStock: 1000,
      });

    // Create product with 4-stage route: CNC (100) -> SANDING (70) -> CHECKING (90) -> OILING (60)
    const prodRes = await request(app)
      .post('/api/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `P5-PROD-${suffix}`,
        name: 'Acceptance Test Chair',
        category: 'Chairs',
        bomItems: [
          { materialId: matRes.body.data.id, quantityPerPiece: 0.5, expectedWastagePct: 10 },
        ],
        routeSteps: [
          { departmentId: cncDeptId, stepOrder: 1, cycleTimeMinutesPerPiece: 4 },
          { departmentId: sandingDeptId, stepOrder: 2, cycleTimeMinutesPerPiece: 6 },
          { departmentId: checkingDeptId, stepOrder: 3, cycleTimeMinutesPerPiece: 3 },
          { departmentId: oilingDeptId, stepOrder: 4, cycleTimeMinutesPerPiece: 7 },
        ],
      });

    const ordRes = await request(app)
      .post('/api/production/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        orderNumber: `P5-ORD-${suffix}`,
        productId: prodRes.body.data.id,
        totalQuantity: 500,
        targetDeliveryDate: '2026-12-10',
      });

    const batchRes = await request(app)
      .post(`/api/production/orders/${ordRes.body.data.id}/batches`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        batchNumber: `P5-B-${suffix}`,
        plannedQuantity: 500,
      });
    batchId = batchRes.body.data.id;
  });

  it('calculates BOM material, wastage, and bottleneck daily/monthly targets', async () => {
    const res = await request(app)
      .get(`/api/predictive/batches/${batchId}/estimation`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    // 500 * 0.5 = 250 base + 10% (25) = 275 total CFT
    expect(Number(res.body.data.estimation.estimatedMaterialQty)).toBe(275);
    expect(Number(res.body.data.estimation.estimatedWastageQty)).toBe(25);
    expect(res.body.data.bottleneckDeptCode).toBe('OILING');
    expect(res.body.data.pipelineDailyTarget).toBe(60);
  });

  it('passes Section 13 Acceptance Test: 500 pcs, 100 CNC done -> Sanding 70/30, Checking arrival, Oiling 60 bottleneck, and dynamic replanning', async () => {
    // Log 100 completed at CNC (400 remaining at CNC, 100 eligible for Sanding)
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
      });
    expect(logRes.status).toBe(201);
    expect(logRes.body.data.stageState.availableWip).toBe(400);

    // Verify automatic dynamic replanning was triggered by PRODUCTION_LOGGED
    const autoLatest = await request(app)
      .get('/api/predictive/latest')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(autoLatest.status).toBe(200);
    expect(autoLatest.body.data.triggeredByEvent).toBe('PRODUCTION_LOGGED');

    // Run isolated Acceptance Test simulation (assuming no other workload)
    const isolatedRes = await request(app)
      .post('/api/predictive/run')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ horizonDays: 30, batchIds: [batchId] });
    expect(isolatedRes.status).toBe(201);

    const forecasts = (
      isolatedRes.body.data.stageForecasts as Array<{
        batch: { id: string };
        department: { code: string };
        dayIndex: number;
        openingQueue: number;
        incomingFromUpstream: number;
        availableCapacity: number;
        plannedOutput: number;
        endingQueue: number;
        isBottleneck: boolean;
        capacityShortfall: number;
      }>
    ).filter((f) => f.batch.id === batchId);

    const sandingDay1 = forecasts.find(
      (f) => f.department.code === 'SANDING' && f.dayIndex === 1
    );
    const checkingDay1 = forecasts.find(
      (f) => f.department.code === 'CHECKING' && f.dayIndex === 1
    );
    const oilingDay1 = forecasts.find(
      (f) => f.department.code === 'OILING' && f.dayIndex === 1
    );

    expect(sandingDay1?.openingQueue).toBe(100);
    expect(sandingDay1?.plannedOutput).toBe(70);

    expect(checkingDay1?.incomingFromUpstream).toBe(70);
    expect(checkingDay1?.plannedOutput).toBe(70);

    expect(oilingDay1?.incomingFromUpstream).toBe(70);
    expect(oilingDay1?.plannedOutput).toBe(60);
    expect(oilingDay1?.endingQueue).toBe(10);
    expect(oilingDay1?.isBottleneck).toBe(true);
    expect(oilingDay1?.capacityShortfall).toBe(10);

    const recs = (
      isolatedRes.body.data.recommendations as Array<{
        batch: { id: string } | null;
        type: string;
        department: { code: string } | null;
      }>
    ).filter((r) => r.batch?.id === batchId);

    expect(recs.some((r) => r.type === 'BOTTLENECK_ALERT' && r.department?.code === 'OILING')).toBe(
      true
    );
    expect(recs.some((r) => r.type === 'RESERVE_CAPACITY' && r.department?.code === 'SANDING')).toBe(
      true
    );
  });
});
