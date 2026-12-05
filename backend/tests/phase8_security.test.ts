import request from 'supertest';
import { describe, expect, it, beforeAll } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();

describe('Phase 8 — Security Audit: Auth Enforcement, RBAC & Data Hygiene', () => {
  let adminToken = '';
  let viewerToken = '';
  const suffix = Date.now().toString().slice(-6);

  beforeAll(async () => {
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@lidlcb.com', password: 'Admin@12345' });
    adminToken = adminRes.body.data.accessToken;

    // Create a VIEWER user to verify read-only enforcement
    const viewerEmail = `viewer-${suffix}@lidlcb.com`;
    await request(app)
      .post('/api/auth/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: viewerEmail,
        password: 'Viewer@12345',
        fullName: 'Audit Viewer',
        roleName: 'VIEWER',
      });

    const vRes = await request(app)
      .post('/api/auth/login')
      .send({ email: viewerEmail, password: 'Viewer@12345' });
    viewerToken = vRes.body.data.accessToken;
  });

  it('rejects unauthenticated access across all protected endpoints with 401', async () => {
    const endpoints = [
      '/api/auth/me',
      '/api/departments',
      '/api/materials',
      '/api/products',
      '/api/production/orders',
      '/api/transfers',
      '/api/store',
      '/api/qc/inspections',
      '/api/dashboard/overview',
      '/api/predictive/latest',
      '/api/audit-logs',
    ];

    for (const ep of endpoints) {
      const res = await request(app).get(ep);
      expect(res.status, `Expected 401 for ${ep}`).toBe(401);
    }
  });

  it('blocks VIEWER role from all mutating endpoints with 403', async () => {
    const checks = [
      request(app)
        .post('/api/materials')
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ code: 'X', name: 'X', category: 'X', unit: 'CFT' }),
      request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ code: 'X', name: 'X', category: 'X' }),
      request(app)
        .post('/api/production/orders')
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({
          orderNumber: 'X',
          productId: 'x',
          totalQuantity: 10,
          targetDeliveryDate: '2026-12-30',
        }),
      request(app)
        .post('/api/transfers')
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({
          batchId: 'x',
          fromDepartmentId: 'a',
          toDepartmentId: 'b',
          requestedQty: 1,
        }),
      request(app)
        .post('/api/store/dispatches')
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ productId: 'x', customerName: 'Test', quantity: 1 }),
      request(app)
        .post('/api/predictive/run')
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ horizonDays: 10 }),
    ];

    const results = await Promise.all(checks);
    for (const r of results) {
      expect(r.status).toBe(403);
    }
  });

  it('never leaks passwordHash in user responses', async () => {
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(JSON.stringify(meRes.body)).not.toContain('passwordHash');

    const usersRes = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(JSON.stringify(usersRes.body)).not.toContain('passwordHash');
  });
});
