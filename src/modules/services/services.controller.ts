import type { RequestHandler } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import * as servicesService from './services.service.js';
import type {
  CreateServiceInput,
  ListServicesQuery,
  UpdateServiceInput,
} from './services.validation.js';

export const create: RequestHandler = asyncHandler(async (req, res) => {
  const service = await servicesService.createService(req.body as CreateServiceInput);
  sendSuccess(res, service, 201);
});

export const list: RequestHandler = asyncHandler(async (req, res) => {
  const result = await servicesService.listServices(req.query as unknown as ListServicesQuery);
  sendPaginated(res, result);
});

export const getOne: RequestHandler = asyncHandler(async (req, res) => {
  const service = await servicesService.getService(req.params.id as string);
  sendSuccess(res, service);
});

export const update: RequestHandler = asyncHandler(async (req, res) => {
  const service = await servicesService.updateService(
    req.params.id as string,
    req.body as UpdateServiceInput,
  );
  sendSuccess(res, service);
});

export const remove: RequestHandler = asyncHandler(async (req, res) => {
  await servicesService.deleteService(req.params.id as string);
  sendNoContent(res);
});
