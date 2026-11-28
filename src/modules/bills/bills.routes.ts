import { Router } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { authenticate } from '../../middlewares/authentication.middleware.js';
import { authorize } from '../../middlewares/authorization.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { uuidParamSchema } from '../../utils/validation-schemas.js';
import * as billsController from './bills.controller.js';
import {
  changeBillStatusSchema,
  createBillSchema,
  listBillsQuerySchema,
  updateBillSchema,
} from './bills.validation.js';

export const billsRouter = Router();

billsRouter.use(authenticate);

billsRouter.get(
  '/',
  authorize('bills:read'),
  validate({ query: listBillsQuerySchema }),
  asyncHandler(billsController.list),
);

billsRouter.post(
  '/',
  authorize('bills:create'),
  validate({ body: createBillSchema }),
  asyncHandler(billsController.create),
);

billsRouter.get(
  '/:id',
  authorize('bills:read'),
  validate({ params: uuidParamSchema }),
  asyncHandler(billsController.getOne),
);

billsRouter.put(
  '/:id',
  authorize('bills:update'),
  validate({ params: uuidParamSchema, body: updateBillSchema }),
  asyncHandler(billsController.update),
);

billsRouter.patch(
  '/:id/status',
  authorize('bills:update'),
  validate({ params: uuidParamSchema, body: changeBillStatusSchema }),
  asyncHandler(billsController.changeStatus),
);

billsRouter.delete(
  '/:id',
  authorize('bills:delete'),
  validate({ params: uuidParamSchema }),
  asyncHandler(billsController.remove),
);
