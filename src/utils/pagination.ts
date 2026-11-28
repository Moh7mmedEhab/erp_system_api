export interface PageRequest {
  page: number;
  limit: number;
  offset: number;
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/**
 * Sorting is allowlisted by each module; this type documents the shape only.
 * Never interpolate an unvalidated column name into SQL.
 */
export interface SortRequest<TColumn extends string> {
  sortBy: TColumn;
  sortOrder: 'asc' | 'desc';
}

export function toPageRequest(page: number, limit: number): PageRequest {
  return { page, limit, offset: (page - 1) * limit };
}

/**
 * Escape LIKE/ILIKE wildcards so a user-supplied search term cannot turn into a
 * wildcard-only pattern.
 */
export function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, (match) => `\\${match}`);
}
