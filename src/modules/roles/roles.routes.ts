import { Router } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { authenticate } from '../../middlewares/authentication.middleware.js';
import { authorize } from '../../middlewares/authorization.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { uuidParamSchema } from '../../utils/validation-schemas.js';
import * as rolesController from './roles.controller.js';
import { createRoleSchema, listRolesQuerySchema, updateRoleSchema } from './roles.validation.js';

export const rolesRouter = Router();

rolesRouter.use(authenticate);

rolesRouter.get(
  '/permissions',
  authorize('roles:read'),
  asyncHandler(rolesController.listPermissions),
);

rolesRouter.get(
  '/',
  authorize('roles:read'),
  validate({ query: listRolesQuerySchema }),
  asyncHandler(rolesController.list),
);

rolesRouter.post(
  '/',
  authorize('roles:create'),
  validate({ body: createRoleSchema }),
  asyncHandler(rolesController.create),
);

rolesRouter.get(
  '/:id',
  authorize('roles:read'),
  validate({ params: uuidParamSchema }),
  asyncHandler(rolesController.getOne),
);

rolesRouter.patch(
  '/:id',
  authorize('roles:update'),
  validate({ params: uuidParamSchema, body: updateRoleSchema }),
  asyncHandler(rolesController.update),
);

rolesRouter.delete(
  '/:id',
  authorize('roles:delete'),
  validate({ params: uuidParamSchema }),
  asyncHandler(rolesController.remove),
);
