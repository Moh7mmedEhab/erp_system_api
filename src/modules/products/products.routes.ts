import { Router } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { authenticate } from '../../middlewares/authentication.middleware.js';
import { authorize } from '../../middlewares/authorization.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { uuidParamSchema } from '../../utils/validation-schemas.js';
import * as productsController from './products.controller.js';
import {
  createProductSchema,
  listProductsQuerySchema,
  updateProductSchema,
} from './products.validation.js';

export const productsRouter = Router();

productsRouter.use(authenticate);

productsRouter.get(
  '/',
  authorize('products:read'),
  validate({ query: listProductsQuerySchema }),
  asyncHandler(productsController.list),
);

productsRouter.post(
  '/',
  authorize('products:create'),
  validate({ body: createProductSchema }),
  asyncHandler(productsController.create),
);

productsRouter.get(
  '/:id',
  authorize('products:read'),
  validate({ params: uuidParamSchema }),
  asyncHandler(productsController.getOne),
);

productsRouter.patch(
  '/:id',
  authorize('products:update'),
  validate({ params: uuidParamSchema, body: updateProductSchema }),
  asyncHandler(productsController.update),
);

productsRouter.delete(
  '/:id',
  authorize('products:delete'),
  validate({ params: uuidParamSchema }),
  asyncHandler(productsController.remove),
);
