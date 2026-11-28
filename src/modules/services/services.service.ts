import { buildPaginationMeta, type PaginatedResult } from '../../utils/http.js';
import { toPageRequest } from '../../utils/pagination.js';
import * as serviceRepository from './services.repositories.js';
import { servicesErrors } from './services.errors.js';
import type { PublicService, ServiceListQuery, ServiceRow } from './services.types.js';
import type { CreateServiceInput, UpdateServiceInput } from './services.validation.js';

export function toPublicService(row: ServiceRow): PublicService {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    description: row.description,
    category: row.category,
    unitPrice: row.unit_price,
    currency: row.currency,
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function createService(input: CreateServiceInput): Promise<PublicService> {
  const row = await serviceRepository.insertService({
    name: input.name,
    code: input.code,
    description: input.description ?? null,
    category: input.category,
    unitPrice: input.unit_price,
    currency: input.currency,
    isActive: input.is_active,
  });
  return toPublicService(row);
}

export async function getService(id: string): Promise<PublicService> {
  const row = await serviceRepository.findServiceById(id);
  if (!row) throw servicesErrors.notFound(id);
  return toPublicService(row);
}

export async function listServices(
  query: ServiceListQuery,
): Promise<PaginatedResult<PublicService>> {
  const page = toPageRequest(query.page, query.limit);
  const { rows, total } = await serviceRepository.listServices({
    q: query.q ?? null,
    code: query.code ?? null,
    category: query.category ?? null,
    isActive: query.is_active === undefined ? null : query.is_active === 'true',
    currency: query.currency ?? null,
    sortBy: query.sort_by,
    sortOrder: query.sort_order,
    limit: page.limit,
    offset: page.offset,
  });

  return {
    items: rows.map(toPublicService),
    meta: buildPaginationMeta(page.page, page.limit, total),
  };
}

export async function updateService(
  id: string,
  input: UpdateServiceInput,
): Promise<PublicService> {
  const assignments: Array<{ column: string; value: unknown }> = [];
  if (input.name !== undefined) assignments.push({ column: 'name', value: input.name });
  if (input.code !== undefined) assignments.push({ column: 'code', value: input.code });
  if (input.description !== undefined) {
    assignments.push({ column: 'description', value: input.description });
  }
  if (input.category !== undefined) {
    assignments.push({ column: 'category', value: input.category });
  }
  if (input.unit_price !== undefined) {
    assignments.push({ column: 'unit_price', value: input.unit_price });
  }
  if (input.currency !== undefined) assignments.push({ column: 'currency', value: input.currency });
  if (input.is_active !== undefined) {
    assignments.push({ column: 'is_active', value: input.is_active });
  }

  const row = await serviceRepository.updateService(id, assignments);
  if (!row) throw servicesErrors.notFound(id);
  return toPublicService(row);
}

export async function deleteService(id: string): Promise<void> {
  const deleted = await serviceRepository.deleteService(id);
  if (!deleted) throw servicesErrors.notFound(id);
}
