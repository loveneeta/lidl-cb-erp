import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { RoleName } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';
import { recordAuditLog } from '../audit/audit.service';

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAccessToken(userId: string, role: RoleName): string {
  return jwt.sign({ sub: userId, role }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

function signRefreshToken(userId: string): string {
  return jwt.sign({ sub: userId, jti: crypto.randomUUID() }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export async function loginUser(
  email: string,
  password: string,
  meta: { ipAddress?: string; userAgent?: string }
) {
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase().trim() },
    include: {
      role: true,
      department: { select: { id: true, code: true, name: true } },
    },
  });

  if (!user || !user.isActive) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const accessToken = signAccessToken(user.id, user.role.name);
  const refreshToken = signRefreshToken(user.id);
  const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: refreshExpiresAt,
      },
    });
    await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    await recordAuditLog(
      {
        userId: user.id,
        action: 'AUTH_LOGIN',
        entityType: 'User',
        entityId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx
    );
  });

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role.name,
      permissions: user.role.permissions,
      department: user.department,
    },
  };
}

export async function refreshAccessToken(refreshToken: string) {
  try {
    jwt.verify(refreshToken, env.JWT_REFRESH_SECRET);
  } catch {
    throw new AppError('Invalid or expired refresh token', 401, 'INVALID_REFRESH_TOKEN');
  }

  const tokenRecord = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(refreshToken) },
    include: {
      user: {
        include: {
          role: true,
          department: { select: { id: true, code: true, name: true } },
        },
      },
    },
  });

  if (!tokenRecord || tokenRecord.revokedAt || tokenRecord.expiresAt < new Date()) {
    throw new AppError('Refresh token has been revoked or expired', 401, 'INVALID_REFRESH_TOKEN');
  }

  if (!tokenRecord.user.isActive) {
    throw new AppError('User account is inactive', 401, 'UNAUTHORIZED');
  }

  const accessToken = signAccessToken(tokenRecord.user.id, tokenRecord.user.role.name);
  return {
    accessToken,
    user: {
      id: tokenRecord.user.id,
      email: tokenRecord.user.email,
      fullName: tokenRecord.user.fullName,
      role: tokenRecord.user.role.name,
      permissions: tokenRecord.user.role.permissions,
      department: tokenRecord.user.department,
    },
  };
}

export async function logoutUser(refreshToken: string | undefined, userId?: string) {
  if (refreshToken) {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  if (userId) {
    await recordAuditLog({
      userId,
      action: 'AUTH_LOGOUT',
      entityType: 'User',
      entityId: userId,
    });
  }
}

export async function createUserAccount(
  input: {
    email: string;
    password: string;
    fullName: string;
    roleName: RoleName;
    departmentId?: string | null;
  },
  actorId: string
) {
  const email = input.email.toLowerCase().trim();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError('Email already registered', 409, 'EMAIL_EXISTS');
  }

  const role = await prisma.role.findUnique({ where: { name: input.roleName } });
  if (!role) {
    throw new AppError('Invalid role specified', 400, 'INVALID_ROLE');
  }

  if (input.departmentId) {
    const dept = await prisma.department.findUnique({ where: { id: input.departmentId } });
    if (!dept) {
      throw new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND');
    }
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  return prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email,
        passwordHash,
        fullName: input.fullName,
        roleId: role.id,
        departmentId: input.departmentId ?? null,
      },
      include: {
        role: true,
        department: { select: { id: true, code: true, name: true } },
      },
    });

    await recordAuditLog(
      {
        userId: actorId,
        action: 'USER_CREATED',
        entityType: 'User',
        entityId: created.id,
        afterData: {
          email: created.email,
          fullName: created.fullName,
          role: created.role.name,
          departmentId: created.departmentId,
        },
      },
      tx
    );

    return {
      id: created.id,
      email: created.email,
      fullName: created.fullName,
      role: created.role.name,
      department: created.department,
      isActive: created.isActive,
      createdAt: created.createdAt,
    };
  });
}
