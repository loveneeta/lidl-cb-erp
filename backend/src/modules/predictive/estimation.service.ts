import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';

export async function calculateBatchEstimation(batchId: string) {
  const batch = await prisma.batch.findUnique({
    where: { id: batchId },
    include: {
      product: {
        include: {
          bomItems: { include: { material: true } },
          routeSteps: {
            orderBy: { stepOrder: 'asc' },
            include: {
              department: { include: { processConfig: true } },
            },
          },
        },
      },
    },
  });

  if (!batch) {
    throw new AppError('Batch not found', 404, 'BATCH_NOT_FOUND');
  }

  let totalMaterialQty = 0;
  let totalWastageQty = 0;

  const materialBreakdown = batch.product.bomItems.map((item) => {
    const baseQty = Number(item.quantityPerPiece) * batch.plannedQuantity;
    const wasteQty = baseQty * (Number(item.expectedWastagePct) / 100);
    const totalReq = baseQty + wasteQty;
    totalMaterialQty += totalReq;
    totalWastageQty += wasteQty;
    return {
      materialId: item.materialId,
      materialCode: item.material.code,
      materialName: item.material.name,
      unit: item.material.unit,
      baseQty: Number(baseQty.toFixed(4)),
      wastageQty: Number(wasteQty.toFixed(4)),
      totalRequiredQty: Number(totalReq.toFixed(4)),
    };
  });

  let totalCycleMinutes = 0;
  let minDailyCapacity = Number.MAX_SAFE_INTEGER;
  let bottleneckDeptCode = '';

  const stageEstimates = batch.product.routeSteps.map((step) => {
    const cfg = step.department.processConfig;
    const dailyCap = cfg?.dailyCapacityPieces ?? 0;
    const effectiveDailyCap = dailyCap > 0 ? dailyCap : batch.plannedQuantity;
    if (dailyCap > 0 && dailyCap < minDailyCapacity) {
      minDailyCapacity = dailyCap;
      bottleneckDeptCode = step.department.code;
    }

    const cycleMins = Number(step.cycleTimeMinutesPerPiece) * batch.plannedQuantity;
    totalCycleMinutes += cycleMins;

    return {
      departmentCode: step.department.code,
      departmentName: step.department.name,
      dailyCapacityPieces: dailyCap,
      monthlyTargetPieces: dailyCap * 26,
      estimatedDaysSequential: Number((batch.plannedQuantity / effectiveDailyCap).toFixed(2)),
      machineCount: cfg?.machineCount ?? 0,
      employeeCount: cfg?.employeeCount ?? 0,
    };
  });

  const pipelineDailyTarget =
    minDailyCapacity === Number.MAX_SAFE_INTEGER ? 0 : minDailyCapacity;
  const estimatedCalendarDays =
    pipelineDailyTarget > 0 ? Math.ceil(batch.plannedQuantity / pipelineDailyTarget) : 1;

  const estimatedCompletionDate = new Date();
  estimatedCompletionDate.setUTCDate(estimatedCompletionDate.getUTCDate() + estimatedCalendarDays);

  const assumptionsSnapshot = {
    plannedQuantity: batch.plannedQuantity,
    pipelineDailyTarget,
    pipelineMonthlyTarget: pipelineDailyTarget * 26,
    bottleneckDeptCode,
    materialBreakdown,
    stageEstimates,
  };

  const saved = await prisma.batchEstimation.upsert({
    where: { batchId: batch.id },
    update: {
      estimatedMaterialQty: totalMaterialQty,
      estimatedWastageQty: totalWastageQty,
      estimatedTotalMinutes: Math.round(totalCycleMinutes),
      estimatedCompletionDate,
      assumptionsSnapshot,
      calculatedAt: new Date(),
    },
    create: {
      batchId: batch.id,
      estimatedMaterialQty: totalMaterialQty,
      estimatedWastageQty: totalWastageQty,
      estimatedTotalMinutes: Math.round(totalCycleMinutes),
      estimatedCompletionDate,
      assumptionsSnapshot,
    },
  });

  return {
    estimation: saved,
    ...assumptionsSnapshot,
  };
}
