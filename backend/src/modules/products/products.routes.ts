import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';

export const productsRouter = Router();

const bomItemSchema = z.object({
  materialId: z.string().min(1),
  quantityPerPiece: z.number().positive(),
  expectedWastagePct: z.number().min(0).max(100).default(0),
});

const routeStepSchema = z.object({
  departmentId: z.string().min(1),
  stepOrder: z.number().int().positive(),
  isOptional: z.boolean().default(false),
  cycleTimeMinutesPerPiece: z.number().min(0).default(0),
  expectedWastagePct: z.number().min(0).max(100).default(0),
  reworkTargetDepartmentId: z.string().nullable().optional(),
});

const createProductSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(150),
  category: z.string().min(2).max(80),
  imageUrl: z.string().url().optional().or(z.literal('')),
  materialSpecs: z.string().max(1000).optional(),
  qualitySpecs: z.string().max(1000).optional(),
  bomItems: z.array(bomItemSchema).default([]),
  routeSteps: z.array(routeStepSchema).optional(),
});

const updateBomSchema = z.object({
  bomItems: z.array(bomItemSchema),
});

const updateRouteSchema = z.object({
  routeSteps: z.array(routeStepSchema).min(1),
});

productsRouter.get(
  '/',
  requireAuth,
  requirePermission('products:read'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const products = await prisma.product.findMany({
        orderBy: { code: 'asc' },
        include: {
          bomItems: {
            include: {
              material: { select: { id: true, code: true, name: true, unit: true, unitCost: true } },
            },
          },
          routeSteps: {
            orderBy: { stepOrder: 'asc' },
            include: {
              department: { select: { id: true, code: true, name: true, sequenceOrder: true } },
              reworkTargetDepartment: { select: { id: true, code: true, name: true } },
            },
          },
        },
      });
      res.json({ success: true, data: products });
    } catch (err) {
      next(err);
    }
  }
);

productsRouter.get(
  '/:id',
  requireAuth,
  requirePermission('products:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const product = await prisma.product.findUnique({
        where: { id: String(req.params.id) },
        include: {
          bomItems: {
            include: {
              material: { select: { id: true, code: true, name: true, unit: true, unitCost: true } },
            },
          },
          routeSteps: {
            orderBy: { stepOrder: 'asc' },
            include: {
              department: { select: { id: true, code: true, name: true, sequenceOrder: true } },
              reworkTargetDepartment: { select: { id: true, code: true, name: true } },
            },
          },
        },
      });
      if (!product) {
        throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
      }
      res.json({ success: true, data: product });
    } catch (err) {
      next(err);
    }
  }
);

productsRouter.post(
  '/',
  requireAuth,
  requirePermission('products:write'),
  validateBody(createProductSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const code = req.body.code.toUpperCase().trim();
      const existing = await prisma.product.findUnique({ where: { code } });
      if (existing) {
        throw new AppError(`Product code ${code} already exists`, 409, 'DUPLICATE_CODE');
      }

      const defaultDepts = req.body.routeSteps?.length
        ? null
        : await prisma.department.findMany({ orderBy: { sequenceOrder: 'asc' } });

      const routeToCreate = req.body.routeSteps?.length
        ? req.body.routeSteps
        : (defaultDepts ?? []).map((d) => ({
            departmentId: d.id,
            stepOrder: d.sequenceOrder,
            isOptional: false,
            cycleTimeMinutesPerPiece: 0,
            expectedWastagePct: 0,
            reworkTargetDepartmentId: null,
          }));

      const created = await prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            code,
            name: req.body.name,
            category: req.body.category,
            imageUrl: req.body.imageUrl || null,
            materialSpecs: req.body.materialSpecs || null,
            qualitySpecs: req.body.qualitySpecs || null,
            bomItems: {
              create: req.body.bomItems.map((b: z.infer<typeof bomItemSchema>) => ({
                materialId: b.materialId,
                quantityPerPiece: b.quantityPerPiece,
                expectedWastagePct: b.expectedWastagePct,
              })),
            },
            routeSteps: {
              create: routeToCreate.map((s: z.infer<typeof routeStepSchema>) => ({
                departmentId: s.departmentId,
                stepOrder: s.stepOrder,
                isOptional: s.isOptional,
                cycleTimeMinutesPerPiece: s.cycleTimeMinutesPerPiece,
                expectedWastagePct: s.expectedWastagePct,
                reworkTargetDepartmentId: s.reworkTargetDepartmentId || null,
              })),
            },
          },
          include: {
            bomItems: {
              include: {
                material: { select: { id: true, code: true, name: true, unit: true } },
              },
            },
            routeSteps: {
              orderBy: { stepOrder: 'asc' },
              include: {
                department: { select: { id: true, code: true, name: true } },
                reworkTargetDepartment: { select: { id: true, code: true, name: true } },
              },
            },
          },
        });

        await recordAuditLog(
          {
            userId: req.user!.id,
            action: 'PRODUCT_CREATED',
            entityType: 'Product',
            entityId: product.id,
            afterData: { code: product.code, name: product.name, bomCount: product.bomItems.length },
          },
          tx
        );

        return product;
      });

      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);

productsRouter.put(
  '/:id/bom',
  requireAuth,
  requirePermission('products:write'),
  validateBody(updateBomSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const productId = String(req.params.id);
      const product = await prisma.product.findUnique({ where: { id: productId } });
      if (!product) {
        throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
      }

      const updated = await prisma.$transaction(async (tx) => {
        await tx.billOfMaterialItem.deleteMany({ where: { productId } });
        if (req.body.bomItems.length > 0) {
          await tx.billOfMaterialItem.createMany({
            data: req.body.bomItems.map((b: z.infer<typeof bomItemSchema>) => ({
              productId,
              materialId: b.materialId,
              quantityPerPiece: b.quantityPerPiece,
              expectedWastagePct: b.expectedWastagePct,
            })),
          });
        }

        const items = await tx.billOfMaterialItem.findMany({
          where: { productId },
          include: {
            material: { select: { id: true, code: true, name: true, unit: true } },
          },
        });

        await recordAuditLog(
          {
            userId: req.user!.id,
            action: 'PRODUCT_BOM_UPDATED',
            entityType: 'Product',
            entityId: productId,
            afterData: items,
          },
          tx
        );

        return items;
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

productsRouter.put(
  '/:id/route',
  requireAuth,
  requirePermission('products:write'),
  validateBody(updateRouteSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const productId = String(req.params.id);
      const product = await prisma.product.findUnique({ where: { id: productId } });
      if (!product) {
        throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
      }

      const updated = await prisma.$transaction(async (tx) => {
        await tx.productRouteStep.deleteMany({ where: { productId } });
        await tx.productRouteStep.createMany({
          data: req.body.routeSteps.map((s: z.infer<typeof routeStepSchema>) => ({
            productId,
            departmentId: s.departmentId,
            stepOrder: s.stepOrder,
            isOptional: s.isOptional,
            cycleTimeMinutesPerPiece: s.cycleTimeMinutesPerPiece,
            expectedWastagePct: s.expectedWastagePct,
            reworkTargetDepartmentId: s.reworkTargetDepartmentId || null,
          })),
        });

        const steps = await tx.productRouteStep.findMany({
          where: { productId },
          orderBy: { stepOrder: 'asc' },
          include: {
            department: { select: { id: true, code: true, name: true } },
            reworkTargetDepartment: { select: { id: true, code: true, name: true } },
          },
        });

        await recordAuditLog(
          {
            userId: req.user!.id,
            action: 'PRODUCT_ROUTE_UPDATED',
            entityType: 'Product',
            entityId: productId,
            afterData: steps,
          },
          tx
        );

        return steps;
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);
