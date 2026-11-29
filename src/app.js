import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import { env, corsOrigins, isProduction } from './config/env.js';
import { pool } from './config/db.js';
import { csrfProtection } from './middlewares/csrf.middleware.js';
import { authenticate } from './middlewares/authentication.middleware.js';
import { errorHandler, notFoundHandler } from './middlewares/error.middleware.js';
import { requestLogger } from './middlewares/request-logger.middleware.js';
import { uploadsRoot } from './middlewares/upload.middleware.js';
import { PgSessionStore } from './modules/auth/auth.session-store.js';
import { SESSION_COOKIE_NAME } from './modules/auth/auth.constants.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { customersRouter } from './modules/customers/customers.routes.js';
import { rolesRouter } from './modules/roles/roles.routes.js';
import { employeesRouter } from './modules/employees/employees.routes.js';
import { notesRouter } from './modules/notes/notes.routes.js';
import { productsRouter } from './modules/products/products.routes.js';
import { servicesRouter } from './modules/services/services.routes.js';
import { billsRouter } from './modules/bills/bills.routes.js';
const app = express();
const ALLOWED_HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];
const allowedHttpMethods = new Set(ALLOWED_HTTP_METHODS);
app.disable('x-powered-by');
app.set('trust proxy', env.TRUST_PROXY);
app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
});
app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use(cors({
    origin(origin, callback) {
        if (!origin || corsOrigins.includes(origin)) {
            callback(null, true);
            return;
        }
        callback(null, false);
    },
    credentials: true,
    methods: ALLOWED_HTTP_METHODS,
    allowedHeaders: ['Content-Type', 'Authorization', 'x-csrf-token'],
    exposedHeaders: ['x-request-id', 'Retry-After', 'X-RateLimit-Limit', 'X-RateLimit-Remaining'],
    maxAge: 600,
}));
app.use(requestLogger());
app.use((req, res, next) => {
    if (allowedHttpMethods.has(req.method)) {
        next();
        return;
    }
    res.setHeader('Allow', ALLOWED_HTTP_METHODS.join(', '));
    res.status(405).json({
        success: false,
        error: { code: 'METHOD_NOT_ALLOWED', message: 'HTTP method is not allowed' },
    });
});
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
        sameSite: 'lax',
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
app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
});
app.get('/health/details', authenticate, async (_req, res) => {
    try {
        await pool.query('SELECT 1');
        res.json({ success: true, data: { status: 'ok', database: 'up' } });
    }
    catch {
        res.status(503).json({
            success: false,
            error: { code: 'SERVICE_UNAVAILABLE', message: 'Database is unavailable' },
        });
    }
});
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
