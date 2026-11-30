import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import { pool } from './config/db.js';
import { env, corsOrigins, isProduction } from './config/env.js';
import { csrfProtection } from './middlewares/csrf.middleware.js';
import { errorHandler, notFoundHandler } from './middlewares/error.middleware.js';
import { asyncHandler } from './utils/async-handler.js';
import { requestLogger } from './middlewares/request-logger.middleware.js';
import { uploadsRoot } from './middlewares/upload.middleware.js';
import { PgSessionStore } from './modules/auth/auth.session-store.js';
import { SESSION_COOKIE_NAME } from './modules/auth/auth.constants.js';
import { ApiError } from './utils/api-error.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { customersRouter } from './modules/customers/customers.routes.js';
import { rolesRouter } from './modules/roles/roles.routes.js';
import { employeesRouter } from './modules/employees/employees.routes.js';
import { notesRouter } from './modules/notes/notes.routes.js';
import { productsRouter } from './modules/products/products.routes.js';
import { servicesRouter } from './modules/services/services.routes.js';
import { billsRouter } from './modules/bills/bills.routes.js';
import { authenticate } from './middlewares/authentication.middleware.js';
import { authorize } from './middlewares/authorization.middleware.js';
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', env.TRUST_PROXY);
app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
});
app.use(cors({
    origin(origin, callback) {
        callback(null, !origin || corsOrigins.includes(origin));
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-csrf-token'],
    exposedHeaders: ['x-request-id', 'Retry-After', 'X-RateLimit-Limit', 'X-RateLimit-Remaining'],
    maxAge: 600,
}));
app.use('/api', (req, res, next) => {
    if (req.method === 'OPTIONS') {
        res.sendStatus(204);
        return;
    }
    const allowedMethods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
    if (!allowedMethods.includes(req.method)) {
        res.setHeader('Allow', allowedMethods.join(', '));
        next(new ApiError(405, 'METHOD_NOT_ALLOWED', 'HTTP method is not supported'));
        return;
    }
    next();
});
app.use(requestLogger());
app.use(cookieParser());
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(session({
    name: SESSION_COOKIE_NAME,
    secret: env.SESSION_SECRET,
    store: new PgSessionStore(env.SESSION_TTL_HOURS * 3600),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
        httpOnly: true,
        secure: isProduction,
        sameSite: env.SESSION_COOKIE_SAMESITE,
        path: '/',
        maxAge: env.SESSION_TTL_HOURS * 3600 * 1000,
    },
}));
app.use(csrfProtection());
// Uploaded profile images are served read-only from a dedicated directory.
app.use('/uploads', express.static(uploadsRoot, {
    index: false,
    dotfiles: 'deny',
    fallthrough: true,
    maxAge: '1h',
}));
export const detailedHealth = asyncHandler(async (_req, res) => {
    try {
        await pool.query('SELECT 1');
        res.json({
            success: true,
            data: {
                status: 'ok',
                database: 'connected',
                uptime: Math.floor(process.uptime()),
            },
        });
    } catch (_error) {
        res.status(503).json({
            success: false,
            error: {
                code: 'SERVICE_UNAVAILABLE',
                message: 'Database health check failed',
            },
        });
    }
});
app.get('/health', async (_req, res) => {
    res.json({ success: true, data: { status: 'ok' } });
});
app.get('/health/detailed', authenticate, authorize('audit:read'), detailedHealth);
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/customers', customersRouter);
app.use('/api/v1/roles', rolesRouter);
app.use('/api/v1/employees', employeesRouter);
app.use('/api/v1/notes', notesRouter);
app.use('/api/v1/products', productsRouter);
app.use('/api/v1/services', servicesRouter);
app.use('/api/v1/bills', billsRouter);
app.use(notFoundHandler);
app.use(errorHandler);
export default app;
