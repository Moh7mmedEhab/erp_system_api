import type { AuthContext } from '../modules/auth/auth.types.js';

declare module 'express-session' {
  interface SessionData {
    customerId?: string;
    csrfToken?: string;
  }
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
      requestId?: string;
    }
  }
}

export {};
