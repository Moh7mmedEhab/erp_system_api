import { ApiError } from '../../utils/api-error.js';
export const notesErrors = {
    notFound: (id) => ApiError.notFound(id ? `Note ${id} was not found` : 'Note was not found'),
};
