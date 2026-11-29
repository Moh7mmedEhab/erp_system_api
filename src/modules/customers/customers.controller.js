import { ApiError } from '../../utils/api-error.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { sendNoContent, sendPaginated, sendSuccess } from '../../utils/http.js';
import { requireAuthContext } from '../../middlewares/authentication.middleware.js';
import { buildPublicImagePath, removeStoredImage, removeUploadedFile } from '../../middlewares/upload.middleware.js';
import * as customersService from './customers.service.js';
export const me = asyncHandler(async (req, res) => {
    const auth = requireAuthContext(req);
    const profile = await customersService.getProfile(auth.customerId);
    sendSuccess(res, profile);
});
/**
 * Self-service profile update. Accepts JSON `{ "name": "..." }` or
 * multipart/form-data with an optional `profile_image` file.
 */
export const updateMyProfile = asyncHandler(async (req, res) => {
    const auth = requireAuthContext(req);
    const input = req.body;
    const file = req.file;
    if (!file && input.name === undefined) {
        removeUploadedFile(file);
        throw ApiError.badRequest('Provide a name or a profile_image file');
    }
    const newImagePath = file ? buildPublicImagePath(file.filename) : null;
    try {
        const before = await customersService.getProfile(auth.customerId);
        const updated = await customersService.updateProfile(auth.customerId, input, newImagePath);
        if (newImagePath && before.profileImage) {
            removeStoredImage(before.profileImage);
        }
        sendSuccess(res, updated);
    }
    catch (error) {
        removeUploadedFile(file);
        throw error;
    }
});
export const list = asyncHandler(async (req, res) => {
    const result = await customersService.listCustomers(req.query);
    sendPaginated(res, result);
});
export const getOne = asyncHandler(async (req, res) => {
    const user = await customersService.getCustomer(req.params.id);
    sendSuccess(res, user);
});
export const create = asyncHandler(async (req, res) => {
    const auth = requireAuthContext(req);
    const user = await customersService.createCustomer(auth, req.body);
    sendSuccess(res, user, 201);
});
export const update = asyncHandler(async (req, res) => {
    const auth = requireAuthContext(req);
    const user = await customersService.updateCustomer(auth, req.params.id, req.body);
    sendSuccess(res, user);
});
export const remove = asyncHandler(async (req, res) => {
    const auth = requireAuthContext(req);
    await customersService.deleteCustomer(auth.customerId, req.params.id);
    sendNoContent(res);
});
