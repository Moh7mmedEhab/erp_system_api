export function regenerateSession(req) {
    return new Promise((resolve, reject) => {
        req.session.regenerate((error) => (error ? reject(error) : resolve()));
    });
}
export function saveSession(req) {
    return new Promise((resolve, reject) => {
        req.session.save((error) => (error ? reject(error) : resolve()));
    });
}
export function destroySession(req) {
    return new Promise((resolve, reject) => {
        req.session.destroy((error) => (error ? reject(error) : resolve()));
    });
}
/** Best-effort destroy used when a session is already invalid. */
export async function destroySessionQuietly(req) {
    try {
        await destroySession(req);
    }
    catch {
        // The session row may already be gone; nothing else to do.
    }
}
