import type { RequestHandler } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import { requireAuthContext } from '../../middlewares/authentication.middleware.js';
import * as billsService from './bills.service.js';
import type { BillStatus } from './bills.constants.js';
import type { BillPayloadInput, ChangeBillStatusInput, ListBillsQuery } from './bills.validation.js';

export const create: RequestHandler = asyncHandler(async (req, res) => {
  const auth = requireAuthContext(req);
  const bill = await billsService.createBill(req.body as BillPayloadInput, auth.customerId);
  sendSuccess(res, bill, 201);
});

export const list: RequestHandler = asyncHandler(async (req, res) => {
  const result = await billsService.listBills(req.query as unknown as ListBillsQuery);
  sendPaginated(res, result);
});

export const getOne: RequestHandler = asyncHandler(async (req, res) => {
  const bill = await billsService.getBill(req.params.id as string);
  sendSuccess(res, bill);
});

export const update: RequestHandler = asyncHandler(async (req, res) => {
  const bill = await billsService.updateBill(
    req.params.id as string,
    req.body as BillPayloadInput,
  );
  sendSuccess(res, bill);
});

export const changeStatus: RequestHandler = asyncHandler(async (req, res) => {
  const { status } = req.body as ChangeBillStatusInput;
  const bill = await billsService.changeBillStatus(req.params.id as string, status as BillStatus);
  sendSuccess(res, bill);
});

export const remove: RequestHandler = asyncHandler(async (req, res) => {
  await billsService.deleteBill(req.params.id as string);
  sendNoContent(res);
});
