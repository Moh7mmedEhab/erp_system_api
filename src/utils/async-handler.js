/**
 * Express 5 forwards rejected promises to the error middleware automatically,
 * but wrapping keeps the contract explicit and works the same on Express 4.
 *
 * The handler may return anything; only rejections matter.
 */
export function asyncHandler(handler) {
    return (req, res, next) => {
        try {
            Promise.resolve(handler(req, res, next)).catch(next);
        }
        catch (error) {
            next(error);
        }
    };
}
