import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { errorHandler } from './utils/errors';
import { authRouter } from './modules/auth/auth.routes';
import { departmentsRouter } from './modules/departments/departments.routes';
import { auditRouter } from './modules/audit/audit.routes';
import { materialsRouter } from './modules/materials/materials.routes';
import { procurementRouter } from './modules/procurement/procurement.routes';
import { productsRouter } from './modules/products/products.routes';
import { productionRouter } from './modules/production/production.routes';
import { transfersRouter } from './modules/transfers/transfers.routes';
import { predictiveRouter } from './modules/predictive/predictive.routes';
import { storeRouter } from './modules/store/store.routes';
import { qcRouter } from './modules/qc/qc.routes';
import { dashboardRouter } from './modules/dashboard/dashboard.routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = new Set(
    env.CORS_ORIGIN.split(',')
      .map((o) => o.trim())
      .filter(Boolean)
  );
  if (process.env.VERCEL_URL) {
    allowedOrigins.add(`https://${process.env.VERCEL_URL}`);
  }

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  if (env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      service: 'lidl-cb-api',
      phase: 1,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/departments', departmentsRouter);
  app.use('/api/audit-logs', auditRouter);
  app.use('/api/materials', materialsRouter);
  app.use('/api/procurement', procurementRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/production', productionRouter);
  app.use('/api/transfers', transfersRouter);
  app.use('/api/predictive', predictiveRouter);
  app.use('/api/store', storeRouter);
  app.use('/api/qc', qcRouter);
  app.use('/api/dashboard', dashboardRouter);

  app.use(errorHandler);
  return app;
}
