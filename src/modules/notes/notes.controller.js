import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import { requireAuthContext } from '../../middlewares/authentication.middleware.js';
import * as notesService from './notes.service.js';
export const create = asyncHandler(async (req, res) => {
    const auth = requireAuthContext(req);
    const note = await notesService.createNote(req.body, auth.customerId);
    sendSuccess(res, note, 201);
});
export const list = asyncHandler(async (req, res) => {
    const result = await notesService.listNotes(req.query);
    sendPaginated(res, result);
});
export const getOne = asyncHandler(async (req, res) => {
    const note = await notesService.getNote(req.params.id);
    sendSuccess(res, note);
});
export const update = asyncHandler(async (req, res) => {
    const note = await notesService.updateNote(req.params.id, req.body);
    sendSuccess(res, note);
});
export const remove = asyncHandler(async (req, res) => {
    await notesService.deleteNote(req.params.id);
    sendNoContent(res);
});
