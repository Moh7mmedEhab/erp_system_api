import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import * as servicesService from './services.service.js';
export const create = asyncHandler(async (req, res) => {
    const service = await servicesService.createService(req.body);
    sendSuccess(res, service, 201);
});
export const list = asyncHandler(async (req, res) => {
    const result = await servicesService.listServices(req.query);
    sendPaginated(res, result);
});
export const getOne = asyncHandler(async (req, res) => {
    const service = await servicesService.getService(req.params.id);
    sendSuccess(res, service);
});
export const update = asyncHandler(async (req, res) => {
    const service = await servicesService.updateService(req.params.id, req.body);
    sendSuccess(res, service);
});
export const remove = asyncHandler(async (req, res) => {
    await servicesService.deleteService(req.params.id);
    sendNoContent(res);
});
