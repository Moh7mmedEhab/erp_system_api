import { Router } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { authenticate } from '../../middlewares/authentication.middleware.js';
import { authorize } from '../../middlewares/authorization.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import { uuidParamSchema } from '../../utils/validation-schemas.js';
import * as notesController from './notes.controller.js';
import { createNoteSchema, listNotesQuerySchema, updateNoteSchema } from './notes.validation.js';

export const notesRouter = Router();

notesRouter.use(authenticate);

notesRouter.get(
  '/',
  authorize('notes:read'),
  validate({ query: listNotesQuerySchema }),
  asyncHandler(notesController.list),
);

notesRouter.post(
  '/',
  authorize('notes:create'),
  validate({ body: createNoteSchema }),
  asyncHandler(notesController.create),
);

notesRouter.get(
  '/:id',
  authorize('notes:read'),
  validate({ params: uuidParamSchema }),
  asyncHandler(notesController.getOne),
);

notesRouter.patch(
  '/:id',
  authorize('notes:update'),
  validate({ params: uuidParamSchema, body: updateNoteSchema }),
  asyncHandler(notesController.update),
);

notesRouter.delete(
  '/:id',
  authorize('notes:delete'),
  validate({ params: uuidParamSchema }),
  asyncHandler(notesController.remove),
);
