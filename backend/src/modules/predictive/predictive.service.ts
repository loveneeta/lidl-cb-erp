import { OrderStatus, Prisma, RecommendationSeverity, TransferStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { sendTelegramAlert } from '../notifications/telegram.service';

function addUtcDays(base: Date, days: number): Date {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function runPredictiveForecast(
  triggeredByEvent: string,
  triggeredByUserId?: string | null,
  horizonDays = 30,
  batchIds?: string[]
) {
  const today = new Date();
  const startDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const endDate = addUtcDays(startDate, horizonDays);

  const [departments, activeBatches, calendarEntries, downtimes, inTransitTransfers] =
    await Promise.all([
      prisma.department.findMany({
        where: { isActive: true },
        orderBy: { sequenceOrder: 'asc' },
        include: { processConfig: true },
      }),
      prisma.batch.findMany({
        where: {
          status: { in: [OrderStatus.PLANNED, OrderStatus.IN_PROGRESS] },
          ...(batchIds && batchIds.length > 0 ? { id: { in: batchIds } } : {}),
        },
        include: {
          productionOrder: true,
          product: {
            include: {
              routeSteps: {
                orderBy: { stepOrder: 'asc' },
                include: { department: true },
              },
            },
          },
          stageStates: true,
        },
        orderBy: [
          { productionOrder: { priority: 'asc' } },
          { productionOrder: { targetDeliveryDate: 'asc' } },
          { createdAt: 'asc' },
        ],
      }),
      prisma.workCalendar.findMany({
        where: { date: { gte: startDate, lte: endDate } },
      }),
      prisma.plannedDowntime.findMany({
        where: { endDate: { gte: startDate }, startDate: { lte: endDate } },
      }),
      prisma.transferRequest.findMany({
        where: { status: TransferStatus.APPROVED_IN_TRANSIT },
      }),
    ]);

  // Build daily effective capacity map: deptId -> dayIndex (1..horizonDays) -> capacity
  const remainingCapacity = new Map<string, number[]>();
  for (const dept of departments) {
    const baseCap = dept.processConfig?.dailyCapacityPieces ?? 0;
    const caps: number[] = [0]; // 1-indexed
    for (let day = 1; day <= horizonDays; day++) {
      const dateObj = addUtcDays(startDate, day - 1);
      const dateStr = isoDate(dateObj);

      const holiday = calendarEntries.find(
        (c) =>
          isoDate(c.date) === dateStr &&
          (c.departmentId === null || c.departmentId === dept.id) &&
          !c.isWorkingDay
      );
      if (holiday) {
        caps.push(0);
        continue;
      }

      let lossPct = 0;
      for (const dt of downtimes) {
        if (
          dt.departmentId === dept.id &&
          isoDate(dt.startDate) <= dateStr &&
          isoDate(dt.endDate) >= dateStr
        ) {
          lossPct = Math.max(lossPct, Number(dt.capacityLossPct));
        }
      }
      const effective = Math.max(0, Math.floor(baseCap * (1 - lossPct / 100)));
      caps.push(effective);
    }
    remainingCapacity.set(dept.id, caps);
  }

  const stageForecastRows: Prisma.StageForecastCreateManyInput[] = [];
  const recommendationRows: Omit<Prisma.RecommendationCreateManyInput, 'forecastRunId'>[] = [];
  const batchExpectedDates = new Map<string, Date>();

  for (const batch of activeBatches) {
    const route = batch.product.routeSteps.filter((s) => !s.department.isStoreStage);
    if (route.length === 0) continue;

    const stateByDept = new Map(batch.stageStates.map((st) => [st.departmentId, st]));
    const queue = new Map<string, number>();

    // Initialize queues:
    // Stage WIP = availableWip + any completed pieces eligible/in-transit ready for downstream
    for (let i = 0; i < route.length; i++) {
      const step = route[i];
      const st = stateByDept.get(step.departmentId);
      const currentWip = st?.availableWip ?? 0;
      queue.set(step.departmentId, (queue.get(step.departmentId) ?? 0) + currentWip);

      // Completed pieces eligible for transfer (or pending/in-transit) enter the NEXT stage's Day 1 queue
      if (i + 1 < route.length) {
        const nextDeptId = route[i + 1].departmentId;
        const eligible = st?.eligibleForTransferQty ?? 0;
        const inTransit = inTransitTransfers
          .filter(
            (t) =>
              t.batchId === batch.id &&
              t.fromDepartmentId === step.departmentId &&
              t.toDepartmentId === nextDeptId
          )
          .reduce((sum, t) => sum + (t.approvedQty ?? t.requestedQty), 0);

        if (eligible + inTransit > 0) {
          queue.set(nextDeptId, (queue.get(nextDeptId) ?? 0) + eligible + inTransit);
        }
      }
    }

    const lastStageDeptId = route[route.length - 1].departmentId;
    let totalFinishedAtLastStage = stateByDept.get(lastStageDeptId)?.completedQty ?? 0;
    const totalNeeded = batch.plannedQuantity;
    let completionDate: Date | null = null;

    // Emit initial current-status recommendations
    for (let i = 0; i < route.length; i++) {
      const step = route[i];
      const st = stateByDept.get(step.departmentId);
      if (st && st.availableWip > 0) {
        const baseCap =
          departments.find((d) => d.id === step.departmentId)?.processConfig?.dailyCapacityPieces ??
          0;
        const nextBatchTarget = Math.min(st.availableWip, baseCap > 0 ? baseCap : st.availableWip);
        recommendationRows.push({
          batchId: batch.id,
          departmentId: step.departmentId,
          severity: RecommendationSeverity.INFO,
          type: 'PREPARE_NEXT',
          message: `${step.department.code} has ${st.availableWip} pieces remaining on ${batch.batchNumber}; prepare next ${nextBatchTarget} pieces.`,
          targetDate: startDate,
          targetQty: nextBatchTarget,
        });
      }
    }

    // Multi-day overlapping pipeline simulation
    for (let day = 1; day <= horizonDays; day++) {
      const forecastDate = addUtcDays(startDate, day - 1);
      const incomingThisDay = new Map<string, number>();

      for (let i = 0; i < route.length; i++) {
        const step = route[i];
        const deptId = step.departmentId;
        const openingQueue = queue.get(deptId) ?? 0;
        const incoming = incomingThisDay.get(deptId) ?? 0;
        const totalAvailable = openingQueue + incoming;

        const deptCaps = remainingCapacity.get(deptId)!;
        const availCap = deptCaps[day] ?? 0;
        const plannedOutput = Math.min(totalAvailable, availCap);
        deptCaps[day] = availCap - plannedOutput;

        const endingQueue = totalAvailable - plannedOutput;
        queue.set(deptId, endingQueue);

        const isBottleneck = endingQueue > 0 && plannedOutput === availCap && availCap > 0;
        const capacityShortfall = isBottleneck ? endingQueue : 0;

        if (totalAvailable > 0 || plannedOutput > 0) {
          stageForecastRows.push({
            forecastRunId: '', // filled in create
            batchId: batch.id,
            departmentId: deptId,
            dayIndex: day,
            forecastDate,
            openingQueue,
            incomingFromUpstream: incoming,
            availableCapacity: availCap,
            plannedOutput,
            endingQueue,
            isBottleneck,
            capacityShortfall,
          });

          if (day === 1 && plannedOutput > 0) {
            recommendationRows.push({
              batchId: batch.id,
              departmentId: deptId,
              severity: RecommendationSeverity.INFO,
              type: 'RESERVE_CAPACITY',
              message: `${step.department.code} should reserve capacity for ${plannedOutput} pieces on Day 1 (${isoDate(forecastDate)}).`,
              targetDate: forecastDate,
              targetQty: plannedOutput,
            });
          }

          if (isBottleneck && day <= 3) {
            recommendationRows.push({
              batchId: batch.id,
              departmentId: deptId,
              severity: RecommendationSeverity.WARNING,
              type: 'BOTTLENECK_ALERT',
              message: `${step.department.code} is a bottleneck on Day ${day} (${isoDate(forecastDate)}): demand ${totalAvailable} vs capacity ${availCap} (shortfall ${capacityShortfall} pcs).`,
              targetDate: forecastDate,
              targetQty: capacityShortfall,
            });
          }
        }

        // Downstream overlapping arrival
        if (plannedOutput > 0) {
          if (i + 1 < route.length) {
            const nextDeptId = route[i + 1].departmentId;
            incomingThisDay.set(nextDeptId, (incomingThisDay.get(nextDeptId) ?? 0) + plannedOutput);
          } else {
            totalFinishedAtLastStage += plannedOutput;
          }
        }
      }

      if (!completionDate && totalFinishedAtLastStage >= totalNeeded) {
        completionDate = forecastDate;
      }
    }

    if (completionDate) {
      batchExpectedDates.set(batch.id, completionDate);
      if (completionDate > batch.productionOrder.targetDeliveryDate) {
        recommendationRows.push({
          batchId: batch.id,
          departmentId: null,
          severity: RecommendationSeverity.CRITICAL,
          type: 'DEADLINE_RISK',
          message: `Batch ${batch.batchNumber} expected completion (${isoDate(completionDate)}) exceeds delivery deadline (${isoDate(batch.productionOrder.targetDeliveryDate)}). Additional capacity is needed.`,
          targetDate: completionDate,
          targetQty: batch.plannedQuantity,
        });
      }
    }
  }

  const savedRun = await prisma.$transaction(async (tx) => {
    const run = await tx.forecastRun.create({
      data: {
        triggeredByEvent,
        triggeredByUserId: triggeredByUserId ?? null,
        horizonDays,
      },
    });

    if (stageForecastRows.length > 0) {
      await tx.stageForecast.createMany({
        data: stageForecastRows.map((r) => ({ ...r, forecastRunId: run.id })),
      });
    }

    if (recommendationRows.length > 0) {
      await tx.recommendation.createMany({
        data: recommendationRows.map((r) => ({ ...r, forecastRunId: run.id })),
      });
    }

    for (const [bId, expDate] of batchExpectedDates.entries()) {
      await tx.batch.update({
        where: { id: bId },
        data: { expectedCompletionDate: expDate },
      });
    }

    return tx.forecastRun.findUnique({
      where: { id: run.id },
      include: {
        stageForecasts: {
          orderBy: [{ dayIndex: 'asc' }, { department: { sequenceOrder: 'asc' } }],
          include: {
            batch: { select: { id: true, batchNumber: true, plannedQuantity: true } },
            department: { select: { id: true, code: true, name: true, sequenceOrder: true } },
          },
        },
        recommendations: {
          include: {
            batch: { select: { id: true, batchNumber: true } },
            department: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });
  });

  const criticalAlerts = recommendationRows.filter(
    (r) => r.type === 'BOTTLENECK_ALERT' || r.type === 'DEADLINE_RISK'
  );
  if (criticalAlerts.length > 0) {
    const summary = criticalAlerts
      .slice(0, 5)
      .map((a) => `• ${a.message}`)
      .join('\n');
    void sendTelegramAlert(`LIDL CB Predictive Alerts (${triggeredByEvent}):\n${summary}`);
  }

  return savedRun;
}
