import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import { requireAuthContext } from '../../middlewares/authentication.middleware.js';
import * as billsService from './bills.service.js';
export const create = asyncHandler(async (req, res) => {
    const auth = requireAuthContext(req);
    const bill = await billsService.createBill(req.body, auth.customerId);
    sendSuccess(res, bill, 201);
});
export const list = asyncHandler(async (req, res) => {
    const result = await billsService.listBills(req.query);
    sendPaginated(res, result);
});
export const getOne = asyncHandler(async (req, res) => {
    const bill = await billsService.getBill(req.params.id);
    sendSuccess(res, bill);
});
export const update = asyncHandler(async (req, res) => {
    const bill = await billsService.updateBill(req.params.id, req.body);
    sendSuccess(res, bill);
});
export const changeStatus = asyncHandler(async (req, res) => {
    const { status } = req.body;
    const bill = await billsService.changeBillStatus(req.params.id, status);
    sendSuccess(res, bill);
});
export const remove = asyncHandler(async (req, res) => {
    await billsService.deleteBill(req.params.id);
    sendNoContent(res);
});
