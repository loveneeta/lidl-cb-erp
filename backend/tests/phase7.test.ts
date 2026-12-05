import request from 'supertest';
import { describe, expect, it, beforeAll } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();

describe('Phase 7 — Executive & Predictive Planning Dashboards', () => {
  let adminToken = '';

  beforeAll(async () => {
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@lidlcb.com', password: 'Admin@12345' });
    adminToken = adminRes.body.data.accessToken;
  });

  it('GET /api/dashboard/overview returns KPIs, 11 department metrics, and store stock', async () => {
    const res = await request(app)
      .get('/api/dashboard/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.kpis).toBeDefined();
    expect(typeof res.body.data.kpis.totalPlannedQuantity).toBe('number');
    expect(typeof res.body.data.kpis.centralStoreStock).toBe('number');
    expect(res.body.data.departmentMetrics).toHaveLength(11);
  });

  it('GET /api/dashboard/predictive-summary answers the 5 key planning questions', async () => {
    const res = await request(app)
      .get('/api/dashboard/predictive-summary')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.hasForecast).toBe(true);
    expect(Array.isArray(res.body.data.tomorrowTargetsByDept)).toBe(true);
    expect(Array.isArray(res.body.data.upstreamArrivalsByDept)).toBe(true);
    expect(Array.isArray(res.body.data.insufficientCapacityDepts)).toBe(true);
    expect(Array.isArray(res.body.data.atRiskBatches)).toBe(true);
    expect(Array.isArray(res.body.data.managementActionsToday)).toBe(true);
  });
});
