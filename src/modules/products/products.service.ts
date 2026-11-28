import { buildPaginationMeta, type PaginatedResult } from '../../utils/http.js';
import { toPageRequest } from '../../utils/pagination.js';
import * as productRepository from './products.repositories.js';
import { productsErrors } from './products.errors.js';
import type { ProductListQuery, ProductRow, PublicProduct } from './products.types.js';
import type { CreateProductInput, UpdateProductInput } from './products.validation.js';

export function toPublicProduct(row: ProductRow): PublicProduct {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    description: row.description,
    unitPrice: row.unit_price,
    currency: row.currency,
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function createProduct(input: CreateProductInput): Promise<PublicProduct> {
  const row = await productRepository.insertProduct({
    name: input.name,
    sku: input.sku,
    description: input.description ?? null,
    unitPrice: input.unit_price,
    currency: input.currency,
    isActive: input.is_active,
  });
  return toPublicProduct(row);
}

export async function getProduct(id: string): Promise<PublicProduct> {
  const row = await productRepository.findProductById(id);
  if (!row) throw productsErrors.notFound(id);
  return toPublicProduct(row);
}

export async function listProducts(
  query: ProductListQuery,
): Promise<PaginatedResult<PublicProduct>> {
  const page = toPageRequest(query.page, query.limit);
  const { rows, total } = await productRepository.listProducts({
    q: query.q ?? null,
    sku: query.sku ?? null,
    isActive: query.is_active === undefined ? null : query.is_active === 'true',
    currency: query.currency ?? null,
    sortBy: query.sort_by,
    sortOrder: query.sort_order,
    limit: page.limit,
    offset: page.offset,
  });

  return {
    items: rows.map(toPublicProduct),
    meta: buildPaginationMeta(page.page, page.limit, total),
  };
}

export async function updateProduct(
  id: string,
  input: UpdateProductInput,
): Promise<PublicProduct> {
  const assignments: Array<{ column: string; value: unknown }> = [];
  if (input.name !== undefined) assignments.push({ column: 'name', value: input.name });
  if (input.sku !== undefined) assignments.push({ column: 'sku', value: input.sku });
  if (input.description !== undefined) {
    assignments.push({ column: 'description', value: input.description });
  }
  if (input.unit_price !== undefined) {
    assignments.push({ column: 'unit_price', value: input.unit_price });
  }
  if (input.currency !== undefined) assignments.push({ column: 'currency', value: input.currency });
  if (input.is_active !== undefined) {
    assignments.push({ column: 'is_active', value: input.is_active });
  }

  const row = await productRepository.updateProduct(id, assignments);
  if (!row) throw productsErrors.notFound(id);
  return toPublicProduct(row);
}

export async function deleteProduct(id: string): Promise<void> {
  // Bill items keep their own product_name/unit_price snapshot and their
  // product_id becomes NULL, so deleting a product never rewrites history.
  const deleted = await productRepository.deleteProduct(id);
  if (!deleted) throw productsErrors.notFound(id);
}
