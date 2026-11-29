import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import * as employeesService from './employees.service.js';
export const create = asyncHandler(async (req, res) => {
    const employee = await employeesService.createEmployee(req.body);
    sendSuccess(res, employee, 201);
});
export const list = asyncHandler(async (req, res) => {
    const result = await employeesService.listEmployees(req.query);
    sendPaginated(res, result);
});
export const getOne = asyncHandler(async (req, res) => {
    const employee = await employeesService.getEmployee(req.params.id);
    sendSuccess(res, employee);
});
export const update = asyncHandler(async (req, res) => {
    const employee = await employeesService.updateEmployee(req.params.id, req.body);
    sendSuccess(res, employee);
});
export const remove = asyncHandler(async (req, res) => {
    await employeesService.deleteEmployee(req.params.id);
    sendNoContent(res);
});
