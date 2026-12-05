import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

const app = createApp();

describe('Phase 1 — Foundation, Auth, RBAC & 11-Stage Pipeline', () => {
  let adminAccessToken = '';
  let adminRefreshToken = '';
  let supervisorAccessToken = '';
  let cncDepartmentId = '';

  it('GET /api/health returns healthy status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.phase).toBe(1);
  });

  it('POST /api/auth/login rejects invalid credentials', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@lidlcb.com', password: 'WrongPassword123' });
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/auth/login succeeds for seeded Admin', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@lidlcb.com', password: 'Admin@12345' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.refreshToken).toBeTruthy();
    expect(res.body.data.user.role).toBe('ADMIN');
    adminAccessToken = res.body.data.accessToken;
    adminRefreshToken = res.body.data.refreshToken;
  });

  it('GET /api/auth/me returns authenticated user', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe('admin@lidlcb.com');
  });

  it('POST /api/auth/refresh issues a fresh access token', async () => {
    const res = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: adminRefreshToken });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeTruthy();
  });

  it('GET /api/departments returns all 11 ordered pipeline stages', async () => {
    const res = await request(app)
      .get('/api/departments')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(res.status).toBe(200);
    const depts = res.body.data as Array<{
      id: string;
      code: string;
      sequenceOrder: number;
      processConfig: { dailyCapacityPieces: number };
    }>;
    expect(depts).toHaveLength(11);
    expect(depts[0].code).toBe('WOOD');
    expect(depts[10].code).toBe('TOTAL_IN_STORE');

    const cnc = depts.find((d) => d.code === 'CNC');
    const sanding = depts.find((d) => d.code === 'SANDING');
    const checking = depts.find((d) => d.code === 'CHECKING');
    const oiling = depts.find((d) => d.code === 'OILING');
    expect(cnc?.processConfig.dailyCapacityPieces).toBe(100);
    expect(sanding?.processConfig.dailyCapacityPieces).toBe(70);
    expect(checking?.processConfig.dailyCapacityPieces).toBe(90);
    expect(oiling?.processConfig.dailyCapacityPieces).toBe(60);
    cncDepartmentId = cnc!.id;
  });

  it('RBAC blocks SUPERVISOR from admin user list and department config edits', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cnc@lidlcb.com', password: 'Supervisor@12345' });
    expect(loginRes.status).toBe(200);
    supervisorAccessToken = loginRes.body.data.accessToken;

    const usersRes = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${supervisorAccessToken}`);
    expect(usersRes.status).toBe(403);

    const cfgRes = await request(app)
      .patch(`/api/departments/${cncDepartmentId}/config`)
      .set('Authorization', `Bearer ${supervisorAccessToken}`)
      .send({
        dailyCapacityPieces: 150,
        shiftHoursPerDay: 8,
        shiftsPerDay: 1,
        machineCount: 4,
        employeeCount: 4,
        requiresMachineAssignment: true,
        requiresQcPass: true,
        allowPartialTransfer: true,
      });
    expect(cfgRes.status).toBe(403);
  });

  it('GET /api/audit-logs records AUTH_LOGIN events', async () => {
    const res = await request(app)
      .get('/api/audit-logs?limit=10')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(res.status).toBe(200);
    const logs = res.body.data as Array<{ action: string }>;
    expect(logs.some((l) => l.action === 'AUTH_LOGIN')).toBe(true);
  });
});
