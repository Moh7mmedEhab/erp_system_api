import type { RequestHandler } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import * as rolesService from './roles.service.js';
import type { CreateRoleInput, ListRolesQuery, UpdateRoleInput } from './roles.validation.js';

export const list: RequestHandler = asyncHandler(async (req, res) => {
  const result = await rolesService.listRoles(req.query as unknown as ListRolesQuery);
  sendPaginated(res, result);
});

export const listPermissions: RequestHandler = asyncHandler(async (_req, res) => {
  const permissions = await rolesService.listPermissions();
  sendSuccess(res, permissions);
});

export const getOne: RequestHandler = asyncHandler(async (req, res) => {
  const role = await rolesService.getRole(req.params.id as string);
  sendSuccess(res, role);
});

export const create: RequestHandler = asyncHandler(async (req, res) => {
  const role = await rolesService.createRole(req.body as CreateRoleInput);
  sendSuccess(res, role, 201);
});

export const update: RequestHandler = asyncHandler(async (req, res) => {
  const role = await rolesService.updateRole(
    req.params.id as string,
    req.body as UpdateRoleInput,
  );
  sendSuccess(res, role);
});

export const remove: RequestHandler = asyncHandler(async (req, res) => {
  await rolesService.deleteRole(req.params.id as string);
  sendNoContent(res);
});
