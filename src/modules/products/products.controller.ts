import type { RequestHandler } from 'express';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import * as productsService from './products.service.js';
import type { CreateProductInput, ListProductsQuery, UpdateProductInput } from './products.validation.js';

export const create: RequestHandler = asyncHandler(async (req, res) => {
  const product = await productsService.createProduct(req.body as CreateProductInput);
  sendSuccess(res, product, 201);
});

export const list: RequestHandler = asyncHandler(async (req, res) => {
  const result = await productsService.listProducts(req.query as unknown as ListProductsQuery);
  sendPaginated(res, result);
});

export const getOne: RequestHandler = asyncHandler(async (req, res) => {
  const product = await productsService.getProduct(req.params.id as string);
  sendSuccess(res, product);
});

export const update: RequestHandler = asyncHandler(async (req, res) => {
  const product = await productsService.updateProduct(
    req.params.id as string,
    req.body as UpdateProductInput,
  );
  sendSuccess(res, product);
});

export const remove: RequestHandler = asyncHandler(async (req, res) => {
  await productsService.deleteProduct(req.params.id as string);
  sendNoContent(res);
});
