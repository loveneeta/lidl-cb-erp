import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { RoleName } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/errors';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: RoleName;
  permissions: string[];
  departmentId: string | null;
  departmentCode: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

interface AccessTokenPayload {
  sub: string;
  role: RoleName;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AppError('Authentication token required', 401, 'UNAUTHORIZED');
    }

    const token = authHeader.slice(7);
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: {
        role: true,
        department: { select: { id: true, code: true } },
      },
    });

    if (!user || !user.isActive) {
      throw new AppError('User account is inactive or does not exist', 401, 'UNAUTHORIZED');
    }

    const permissions = Array.isArray(user.role.permissions)
      ? (user.role.permissions as string[])
      : [];

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role.name,
      permissions,
      departmentId: user.department?.id ?? null,
      departmentCode: user.department?.code ?? null,
    };

    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(new AppError('Invalid or expired authentication token', 401, 'UNAUTHORIZED'));
  }
}

export function requirePermission(permission: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }
    const { permissions } = req.user;
    if (permissions.includes('*') || permissions.includes(permission)) {
      next();
      return;
    }
    next(new AppError(`Missing required permission: ${permission}`, 403, 'FORBIDDEN'));
  };
}

export function requireRole(...roles: RoleName[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError('Insufficient role privileges', 403, 'FORBIDDEN'));
      return;
    }
    next();
  };
}
