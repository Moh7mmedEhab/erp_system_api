import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import * as productsService from './products.service.js';
export const create = asyncHandler(async (req, res) => {
    const product = await productsService.createProduct(req.body);
    sendSuccess(res, product, 201);
});
export const list = asyncHandler(async (req, res) => {
    const result = await productsService.listProducts(req.query);
    sendPaginated(res, result);
});
export const getOne = asyncHandler(async (req, res) => {
    const product = await productsService.getProduct(req.params.id);
    sendSuccess(res, product);
});
export const update = asyncHandler(async (req, res) => {
    const product = await productsService.updateProduct(req.params.id, req.body);
    sendSuccess(res, product);
});
export const remove = asyncHandler(async (req, res) => {
    await productsService.deleteProduct(req.params.id);
    sendNoContent(res);
});
