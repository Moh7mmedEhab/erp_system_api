import { mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/api-error.js';
import { logger } from '../utils/logger.js';
const MIME_EXTENSIONS = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
};
export const ALLOWED_IMAGE_MIME_TYPES = Object.keys(MIME_EXTENSIONS);
/**
 * `UPLOAD_DIR` is the single source of truth: the Multer destination, the
 * `express.static` root and the delete helper all derive from these two paths.
 */
const configuredUploadDirectory = path.resolve(process.cwd(), env.UPLOAD_DIR);
export const uploadDirectory = process.env.VERCEL === '1'
    ? path.join('/tmp/erp-system-api', path.basename(configuredUploadDirectory))
    : configuredUploadDirectory;
export const uploadsRoot = path.dirname(uploadDirectory);
mkdirSync(uploadDirectory, { recursive: true });
const storage = multer.diskStorage({
    destination: (_req, _file, callback) => {
        callback(null, uploadDirectory);
    },
    filename: (_req, file, callback) => {
        // The extension comes from the verified MIME type, never from the client
        // supplied file name.
        const extension = MIME_EXTENSIONS[file.mimetype] ?? '.bin';
        callback(null, `${randomUUID()}${extension}`);
    },
});
const uploader = multer({
    storage,
    limits: {
        fileSize: Math.floor(env.MAX_IMAGE_SIZE_MB * 1024 * 1024),
        files: 1,
        fields: 10,
    },
    fileFilter: (_req, file, callback) => {
        if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
            callback(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Only JPEG, PNG or WebP images are allowed'));
            return;
        }
        callback(null, true);
    },
});
function hasValidSignature(filePath, mimetype) {
    const buffer = readFileSync(filePath);
    if (mimetype === 'image/jpeg') {
        return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (mimetype === 'image/png') {
        const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
        return buffer.length > signature.length && signature.every((byte, index) => buffer[index] === byte);
    }
    if (mimetype === 'image/webp') {
        return (buffer.length > 12 &&
            buffer.toString('ascii', 0, 4) === 'RIFF' &&
            buffer.toString('ascii', 8, 12) === 'WEBP');
    }
    return false;
}
/**
 * Multer writes to disk before the bytes can be inspected, so the declared MIME
 * type is verified against the real file signature. Invalid files are deleted.
 */
export const verifyImageSignature = (req, _res, next) => {
    const file = req.file;
    if (!file) {
        next();
        return;
    }
    try {
        if (!hasValidSignature(file.path, file.mimetype)) {
            unlinkSync(file.path);
            next(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'File content is not a valid image'));
            return;
        }
        next();
    }
    catch (error) {
        logger.error('image_signature_check_failed', { error });
        next(new ApiError(500, 'INTERNAL_ERROR', 'Could not verify uploaded image'));
    }
};
export const profileImageUpload = [
    uploader.single('profile_image'),
    verifyImageSignature,
];
/** Public URL path stored in `customers.profile_image`. */
export function buildPublicImagePath(filename) {
    const relative = path.relative(uploadsRoot, path.join(uploadDirectory, filename));
    return `/uploads/${relative.split(path.sep).join('/')}`;
}
export function removeUploadedFile(file) {
    if (!file)
        return;
    try {
        unlinkSync(file.path);
    }
    catch {
        // Best effort cleanup: the file may already be gone.
    }
}
/**
 * Deletes every file Multer wrote for this request. Called from the central
 * error handler because validation (or any later middleware) can reject a
 * request after the upload has already hit disk.
 */
export function removeRequestUploads(req) {
    const files = req.files;
    if (Array.isArray(files)) {
        for (const file of files)
            removeUploadedFile(file);
    }
    else if (files) {
        for (const group of Object.values(files)) {
            for (const file of group)
                removeUploadedFile(file);
        }
    }
    removeUploadedFile(req.file);
}
/**
 * Deletes a previously stored profile image. Only paths under the configured
 * uploads root are ever touched.
 */
export function removeStoredImage(publicPath) {
    if (!publicPath.startsWith('/uploads/'))
        return;
    const absolute = path.resolve(uploadsRoot, publicPath.slice('/uploads/'.length));
    if (!absolute.startsWith(`${uploadsRoot}${path.sep}`))
        return;
    try {
        unlinkSync(absolute);
    }
    catch {
        // Missing file is not an error.
    }
}
