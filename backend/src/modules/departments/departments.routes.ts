import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';

export const departmentsRouter = Router();

const updateConfigSchema = z.object({
  dailyCapacityPieces: z.number().int().min(0).max(100000),
  shiftHoursPerDay: z.number().min(1).max(24),
  shiftsPerDay: z.number().int().min(1).max(3),
  machineCount: z.number().int().min(0).max(500),
  employeeCount: z.number().int().min(0).max(1000),
  requiresMachineAssignment: z.boolean(),
  requiresQcPass: z.boolean(),
  allowPartialTransfer: z.boolean(),
  processRules: z.record(z.unknown()).optional(),
});

departmentsRouter.get(
  '/',
  requireAuth,
  requirePermission('departments:read'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const departments = await prisma.department.findMany({
        orderBy: { sequenceOrder: 'asc' },
        include: {
          processConfig: true,
          machines: { orderBy: { code: 'asc' } },
          _count: { select: { machines: true, users: true } },
        },
      });
      res.json({ success: true, data: departments });
    } catch (err) {
      next(err);
    }
  }
);

departmentsRouter.patch(
  '/:id/config',
  requireAuth,
  requirePermission('departments:configure'),
  validateBody(updateConfigSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const deptId = String(req.params.id);
      const existing = await prisma.departmentProcessConfig.findUnique({
        where: { departmentId: deptId },
      });
      if (!existing) {
        throw new AppError('Department process config not found', 404, 'NOT_FOUND');
      }

      const updated = await prisma.$transaction(async (tx) => {
        const config = await tx.departmentProcessConfig.update({
          where: { departmentId: deptId },
          data: {
            dailyCapacityPieces: req.body.dailyCapacityPieces,
            shiftHoursPerDay: req.body.shiftHoursPerDay,
            shiftsPerDay: req.body.shiftsPerDay,
            machineCount: req.body.machineCount,
            employeeCount: req.body.employeeCount,
            requiresMachineAssignment: req.body.requiresMachineAssignment,
            requiresQcPass: req.body.requiresQcPass,
            allowPartialTransfer: req.body.allowPartialTransfer,
            ...(req.body.processRules ? { processRules: req.body.processRules } : {}),
          },
        });

        await recordAuditLog(
          {
            userId: req.user!.id,
            action: 'DEPARTMENT_CONFIG_UPDATED',
            entityType: 'DepartmentProcessConfig',
            entityId: config.id,
            beforeData: existing,
            afterData: config,
            ipAddress: req.ip,
          },
          tx
        );

        return config;
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

const createMachineSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(100),
  dailyCapacityPieces: z.number().int().min(1).max(50000),
});

departmentsRouter.post(
  '/:id/machines',
  requireAuth,
  requirePermission('departments:configure'),
  validateBody(createMachineSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const deptId = String(req.params.id);
      const dept = await prisma.department.findUnique({ where: { id: deptId } });
      if (!dept) {
        throw new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND');
      }
      const code = req.body.code.toUpperCase().trim();
      const existing = await prisma.machine.findUnique({ where: { code } });
      if (existing) {
        throw new AppError(`Machine code ${code} already exists`, 409, 'DUPLICATE_CODE');
      }

      const machine = await prisma.$transaction(async (tx) => {
        const created = await tx.machine.create({
          data: {
            departmentId: deptId,
            code,
            name: req.body.name,
            dailyCapacityPieces: req.body.dailyCapacityPieces,
          },
        });
        await recordAuditLog(
          {
            userId: req.user!.id,
            action: 'MACHINE_CREATED',
            entityType: 'Machine',
            entityId: created.id,
            afterData: created,
          },
          tx
        );
        return created;
      });

      res.status(201).json({ success: true, data: machine });
    } catch (err) {
      next(err);
    }
  }
);
