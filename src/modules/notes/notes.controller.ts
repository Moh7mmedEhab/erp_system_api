import type { RequestHandler } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import { requireAuthContext } from '../../middlewares/authentication.middleware.js';
import * as notesService from './notes.service.js';
import type { CreateNoteInput, ListNotesQuery, UpdateNoteInput } from './notes.validation.js';

export const create: RequestHandler = asyncHandler(async (req, res) => {
  const auth = requireAuthContext(req);
  const note = await notesService.createNote(req.body as CreateNoteInput, auth.customerId);
  sendSuccess(res, note, 201);
});

export const list: RequestHandler = asyncHandler(async (req, res) => {
  const result = await notesService.listNotes(req.query as unknown as ListNotesQuery);
  sendPaginated(res, result);
});

export const getOne: RequestHandler = asyncHandler(async (req, res) => {
  const note = await notesService.getNote(req.params.id as string);
  sendSuccess(res, note);
});

export const update: RequestHandler = asyncHandler(async (req, res) => {
  const note = await notesService.updateNote(
    req.params.id as string,
    req.body as UpdateNoteInput,
  );
  sendSuccess(res, note);
});

export const remove: RequestHandler = asyncHandler(async (req, res) => {
  await notesService.deleteNote(req.params.id as string);
  sendNoContent(res);
});
