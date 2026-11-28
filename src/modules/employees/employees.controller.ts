import type { RequestHandler } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import * as employeesService from './employees.service.js';
import type { CreateEmployeeInput, ListEmployeesQuery, UpdateEmployeeInput } from './employees.validation.js';

export const create: RequestHandler = asyncHandler(async (req, res) => {
  const employee = await employeesService.createEmployee(req.body as CreateEmployeeInput);
  sendSuccess(res, employee, 201);
});

export const list: RequestHandler = asyncHandler(async (req, res) => {
  const result = await employeesService.listEmployees(req.query as unknown as ListEmployeesQuery);
  sendPaginated(res, result);
});

export const getOne: RequestHandler = asyncHandler(async (req, res) => {
  const employee = await employeesService.getEmployee(req.params.id as string);
  sendSuccess(res, employee);
});

export const update: RequestHandler = asyncHandler(async (req, res) => {
  const employee = await employeesService.updateEmployee(
    req.params.id as string,
    req.body as UpdateEmployeeInput,
  );
  sendSuccess(res, employee);
});

export const remove: RequestHandler = asyncHandler(async (req, res) => {
  await employeesService.deleteEmployee(req.params.id as string);
  sendNoContent(res);
});
