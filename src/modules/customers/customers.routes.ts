import { Router } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { authenticate } from '../../middlewares/authentication.middleware.js';
import { authorize } from '../../middlewares/authorization.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { profileImageUpload } from '../../middlewares/upload.middleware.js';
import { uuidParamSchema } from '../../utils/validation-schemas.js';
import * as customersController from './customers.controller.js';
import {
  createCustomerSchema,
  listCustomersQuerySchema,
  updateProfileSchema,
  updateCustomerSchema,
} from './customers.validation.js';

export const customersRouter = Router();

customersRouter.use(authenticate);

// Self-service routes must be declared before "/:id".
customersRouter.get('/me', asyncHandler(customersController.me));

customersRouter.patch(
  '/me/profile',
  ...profileImageUpload,
  validate({ body: updateProfileSchema }),
  asyncHandler(customersController.updateMyProfile),
);

customersRouter.get(
  '/',
  authorize('customers:read'),
  validate({ query: listCustomersQuerySchema }),
  asyncHandler(customersController.list),
);

customersRouter.post(
  '/',
  authorize('customers:create'),
  validate({ body: createCustomerSchema }),
  asyncHandler(customersController.create),
);

customersRouter.get(
  '/:id',
  authorize('customers:read'),
  validate({ params: uuidParamSchema }),
  asyncHandler(customersController.getOne),
);

customersRouter.patch(
  '/:id',
  authorize('customers:update'),
  validate({ params: uuidParamSchema, body: updateCustomerSchema }),
  asyncHandler(customersController.update),
);

customersRouter.delete(
  '/:id',
  authorize('customers:delete'),
  validate({ params: uuidParamSchema }),
  asyncHandler(customersController.remove),
);
