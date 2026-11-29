export function buildPaginationMeta(page, limit, total) {
    const totalPages = limit > 0 ? Math.ceil(total / limit) : 0;
    return {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
    };
}
export function sendSuccess(res, data, statusCode = 200) {
    res.status(statusCode).json({ success: true, data });
}
export function sendPaginated(res, result, statusCode = 200) {
    res.status(statusCode).json({
        success: true,
        data: result.items,
        meta: result.meta,
    });
}
export function sendNoContent(res) {
    res.status(204).end();
}
