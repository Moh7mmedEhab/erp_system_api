import { Router } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { authenticate } from '../../middlewares/authentication.middleware.js';
import { authorize } from '../../middlewares/authorization.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { uuidParamSchema } from '../../utils/validation-schemas.js';
import * as servicesController from './services.controller.js';
import {
  createServiceSchema,
  listServicesQuerySchema,
  updateServiceSchema,
} from './services.validation.js';

export const servicesRouter = Router();

servicesRouter.use(authenticate);

servicesRouter.get(
  '/',
  authorize('services:read'),
  validate({ query: listServicesQuerySchema }),
  asyncHandler(servicesController.list),
);

servicesRouter.post(
  '/',
  authorize('services:create'),
  validate({ body: createServiceSchema }),
  asyncHandler(servicesController.create),
);

servicesRouter.get(
  '/:id',
  authorize('services:read'),
  validate({ params: uuidParamSchema }),
  asyncHandler(servicesController.getOne),
);

servicesRouter.patch(
  '/:id',
  authorize('services:update'),
  validate({ params: uuidParamSchema, body: updateServiceSchema }),
  asyncHandler(servicesController.update),
);

servicesRouter.delete(
  '/:id',
  authorize('services:delete'),
  validate({ params: uuidParamSchema }),
  asyncHandler(servicesController.remove),
);
