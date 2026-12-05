import { Router, Request, Response, NextFunction } from 'express';
import { OrderStatus, TransferStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { requireAuth } from '../../middleware/auth';

export const dashboardRouter = Router();

dashboardRouter.get(
  '/overview',
  requireAuth,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [
        departments,
        activeBatches,
        allBatches,
        storeStocks,
        latestForecast,
        recentLogs,
        pendingTransfersCount,
      ] = await Promise.all([
        prisma.department.findMany({
          orderBy: { sequenceOrder: 'asc' },
          include: { processConfig: true, _count: { select: { machines: true } } },
        }),
        prisma.batch.findMany({
          where: { status: { in: [OrderStatus.PLANNED, OrderStatus.IN_PROGRESS] } },
          include: {
            product: { select: { code: true, name: true } },
            productionOrder: { select: { orderNumber: true, targetDeliveryDate: true } },
            stageStates: true,
          },
        }),
        prisma.batch.findMany({
          select: { plannedQuantity: true, status: true },
        }),
        prisma.centralStoreStock.findMany({
          include: { product: { select: { code: true, name: true } } },
        }),
        prisma.forecastRun.findFirst({
          orderBy: { runAt: 'desc' },
          include: {
            stageForecasts: {
              include: { department: { select: { code: true, name: true } } },
            },
            recommendations: {
              include: {
                department: { select: { code: true } },
                batch: { select: { batchNumber: true } },
              },
            },
          },
        }),
        prisma.productionLog.findMany({
          where: {
            loggedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          },
        }),
        prisma.transferRequest.count({
          where: { status: TransferStatus.PENDING_ADMIN },
        }),
      ]);

      const totalPlannedQuantity = allBatches.reduce((sum, b) => sum + b.plannedQuantity, 0);
      const totalStoreStock = storeStocks.reduce((sum, s) => sum + s.quantityOnHand, 0);

      // Total actual completed across all production logs
      const logAgg = await prisma.productionLog.aggregate({
        _sum: { completedQty: true, rejectedQty: true, reworkQty: true, processingMinutes: true },
      });
      const totalActualCompleted = logAgg._sum.completedQty ?? 0;

      // Department-wise WIP, pending, today's & tomorrow's predicted targets, machine/staff utilization
      const departmentMetrics = departments.map((dept) => {
        let wip = 0;
        let eligibleForTransfer = 0;
        for (const b of activeBatches) {
          const st = b.stageStates.find((s) => s.departmentId === dept.id);
          if (st) {
            wip += st.availableWip;
            eligibleForTransfer += st.eligibleForTransferQty;
          }
        }

        const day1Forecast = (latestForecast?.stageForecasts ?? []).filter(
          (f) => f.departmentId === dept.id && f.dayIndex === 1
        );
        const day2Forecast = (latestForecast?.stageForecasts ?? []).filter(
          (f) => f.departmentId === dept.id && f.dayIndex === 2
        );

        const todayTarget = dept.processConfig?.dailyCapacityPieces ?? 0;
        const tomorrowPredicted = day2Forecast.reduce((s, f) => s + f.plannedOutput, 0);
        const day1Predicted = day1Forecast.reduce((s, f) => s + f.plannedOutput, 0);
        const isBottleneck = (latestForecast?.stageForecasts ?? []).some(
          (f) => f.departmentId === dept.id && f.isBottleneck
        );

        const deptLogs24h = recentLogs.filter((l) => l.departmentId === dept.id);
        const output24h = deptLogs24h.reduce((s, l) => s + l.completedQty, 0);
        const mins24h = deptLogs24h.reduce((s, l) => s + l.processingMinutes, 0);
        const staffCount = dept.processConfig?.employeeCount ?? 0;
        const machineCount = dept._count.machines;

        return {
          departmentId: dept.id,
          code: dept.code,
          name: dept.name,
          sequenceOrder: dept.sequenceOrder,
          dailyCapacity: todayTarget,
          availableWip: wip,
          eligibleForTransfer,
          day1Predicted,
          tomorrowPredicted,
          output24h,
          isBottleneck,
          machineUtilizationPct:
            machineCount > 0 && todayTarget > 0
              ? Math.min(100, Math.round((output24h / todayTarget) * 100))
              : null,
          employeeProductivityPiecesPerStaff:
            staffCount > 0 ? Number((output24h / staffCount).toFixed(2)) : 0,
          processingMinutes24h: mins24h,
        };
      });

      const delayedBatches = activeBatches
        .filter(
          (b) =>
            b.expectedCompletionDate &&
            b.expectedCompletionDate > b.productionOrder.targetDeliveryDate
        )
        .map((b) => ({
          batchId: b.id,
          batchNumber: b.batchNumber,
          orderNumber: b.productionOrder.orderNumber,
          productCode: b.product.code,
          plannedQuantity: b.plannedQuantity,
          targetDeliveryDate: b.productionOrder.targetDeliveryDate,
          expectedCompletionDate: b.expectedCompletionDate,
        }));

      const totalCompletedInStore = totalStoreStock;
      const achievementPct =
        totalPlannedQuantity > 0
          ? Number(((totalActualCompleted / totalPlannedQuantity) * 100).toFixed(1))
          : 0;

      res.json({
        success: true,
        data: {
          kpis: {
            totalPlannedQuantity,
            totalActualCompleted,
            achievementPct,
            activeBatchCount: activeBatches.length,
            delayedBatchCount: delayedBatches.length,
            bottleneckCount: departmentMetrics.filter((d) => d.isBottleneck).length,
            centralStoreStock: totalCompletedInStore,
            pendingTransfersCount,
          },
          departmentMetrics,
          delayedBatches,
          storeStocks,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

dashboardRouter.get(
  '/predictive-summary',
  requireAuth,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const latest = await prisma.forecastRun.findFirst({
        orderBy: { runAt: 'desc' },
        include: {
          stageForecasts: {
            orderBy: [{ dayIndex: 'asc' }, { department: { sequenceOrder: 'asc' } }],
            include: {
              department: { select: { id: true, code: true, name: true, sequenceOrder: true } },
              batch: { select: { id: true, batchNumber: true } },
            },
          },
          recommendations: {
            include: {
              department: { select: { code: true, name: true } },
              batch: { select: { batchNumber: true } },
            },
          },
        },
      });

      if (!latest) {
        res.json({
          success: true,
          data: {
            hasForecast: false,
            tomorrowTargetsByDept: [],
            upstreamArrivalsByDept: [],
            insufficientCapacityDepts: [],
            atRiskBatches: [],
            managementActionsToday: [],
          },
        });
        return;
      }

      // 1. What should each department produce tomorrow (dayIndex 1 / 2)?
      const tomorrowMap = new Map<
        string,
        { code: string; name: string; day1Qty: number; day2Qty: number }
      >();
      // 2. How much work will arrive from upstream departments?
      const arrivalMap = new Map<string, { code: string; name: string; incomingDay1And2: number }>();
      // 3. Which department has insufficient capacity?
      const bottleneckMap = new Map<
        string,
        { code: string; name: string; maxShortfall: number; firstDay: number }
      >();

      for (const sf of latest.stageForecasts) {
        if (sf.dayIndex === 1 || sf.dayIndex === 2) {
          const t = tomorrowMap.get(sf.departmentId) ?? {
            code: sf.department.code,
            name: sf.department.name,
            day1Qty: 0,
            day2Qty: 0,
          };
          if (sf.dayIndex === 1) t.day1Qty += sf.plannedOutput;
          if (sf.dayIndex === 2) t.day2Qty += sf.plannedOutput;
          tomorrowMap.set(sf.departmentId, t);

          const arr = arrivalMap.get(sf.departmentId) ?? {
            code: sf.department.code,
            name: sf.department.name,
            incomingDay1And2: 0,
          };
          arr.incomingDay1And2 += sf.incomingFromUpstream;
          arrivalMap.set(sf.departmentId, arr);
        }

        if (sf.isBottleneck) {
          const b = bottleneckMap.get(sf.departmentId);
          if (!b || sf.capacityShortfall > b.maxShortfall) {
            bottleneckMap.set(sf.departmentId, {
              code: sf.department.code,
              name: sf.department.name,
              maxShortfall: sf.capacityShortfall,
              firstDay: b ? Math.min(b.firstDay, sf.dayIndex) : sf.dayIndex,
            });
          }
        }
      }

      // 4. Batches at risk of delay
      const atRiskBatches = latest.recommendations.filter((r) => r.type === 'DEADLINE_RISK');

      res.json({
        success: true,
        data: {
          hasForecast: true,
          runId: latest.id,
          runAt: latest.runAt,
          triggeredByEvent: latest.triggeredByEvent,
          tomorrowTargetsByDept: Array.from(tomorrowMap.values()),
          upstreamArrivalsByDept: Array.from(arrivalMap.values()),
          insufficientCapacityDepts: Array.from(bottleneckMap.values()),
          atRiskBatches,
          managementActionsToday: latest.recommendations,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);
