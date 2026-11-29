export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export function toPageRequest(page, limit) {
    return { page, limit, offset: (page - 1) * limit };
}
/**
 * Escape LIKE/ILIKE wildcards so a user-supplied search term cannot turn into a
 * wildcard-only pattern.
 */
export function escapeLikePattern(term) {
    return term.replace(/[\\%_]/g, (match) => `\\${match}`);
}
