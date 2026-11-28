import { Router } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { authenticate } from '../../middlewares/authentication.middleware.js';
import { authorize } from '../../middlewares/authorization.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { uuidParamSchema } from '../../utils/validation-schemas.js';
import * as employeesController from './employees.controller.js';
import {
  createEmployeeSchema,
  listEmployeesQuerySchema,
  updateEmployeeSchema,
} from './employees.validation.js';

export const employeesRouter = Router();

employeesRouter.use(authenticate);

employeesRouter.get(
  '/',
  authorize('employees:read'),
  validate({ query: listEmployeesQuerySchema }),
  asyncHandler(employeesController.list),
);

employeesRouter.post(
  '/',
  authorize('employees:create'),
  validate({ body: createEmployeeSchema }),
  asyncHandler(employeesController.create),
);

employeesRouter.get(
  '/:id',
  authorize('employees:read'),
  validate({ params: uuidParamSchema }),
  asyncHandler(employeesController.getOne),
);

employeesRouter.patch(
  '/:id',
  authorize('employees:update'),
  validate({ params: uuidParamSchema, body: updateEmployeeSchema }),
  asyncHandler(employeesController.update),
);

employeesRouter.delete(
  '/:id',
  authorize('employees:delete'),
  validate({ params: uuidParamSchema }),
  asyncHandler(employeesController.remove),
);
