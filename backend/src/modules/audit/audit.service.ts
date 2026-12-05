import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';

export interface AuditEntryInput {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeData?: unknown;
  afterData?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function recordAuditLog(
  entry: AuditEntryInput,
  tx?: Prisma.TransactionClient
): Promise<void> {
  const client = tx ?? prisma;
  await client.auditLog.create({
    data: {
      userId: entry.userId ?? null,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      beforeData: entry.beforeData !== undefined ? (entry.beforeData as Prisma.InputJsonValue) : undefined,
      afterData: entry.afterData !== undefined ? (entry.afterData as Prisma.InputJsonValue) : undefined,
      ipAddress: entry.ipAddress ?? null,
      userAgent: entry.userAgent ?? null,
    },
  });
}
