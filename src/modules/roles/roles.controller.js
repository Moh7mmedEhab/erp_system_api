import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import { requireAuthContext } from '../../middlewares/authentication.middleware.js';
import * as rolesService from './roles.service.js';
export const list = asyncHandler(async (req, res) => {
    const result = await rolesService.listRoles(req.query);
    sendPaginated(res, result);
});
export const listPermissions = asyncHandler(async (_req, res) => {
    const permissions = await rolesService.listPermissions();
    sendSuccess(res, permissions);
});
export const getOne = asyncHandler(async (req, res) => {
    const role = await rolesService.getRole(req.params.id);
    sendSuccess(res, role);
});
export const create = asyncHandler(async (req, res) => {
    const role = await rolesService.createRole(requireAuthContext(req), req.body);
    sendSuccess(res, role, 201);
});
export const update = asyncHandler(async (req, res) => {
    const role = await rolesService.updateRole(req.params.id, req.body, requireAuthContext(req));
    sendSuccess(res, role);
});
export const remove = asyncHandler(async (req, res) => {
    await rolesService.deleteRole(req.params.id);
    sendNoContent(res);
});
