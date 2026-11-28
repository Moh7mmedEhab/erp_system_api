import type { PublicCustomer, CustomerRow } from '../modules/customers/customers.types.js';

export function toPublicCustomer(row: CustomerRow): PublicCustomer {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    profileImage: row.profile_image,
    employeeId: row.employee_id,
    status: row.status,
    emailVerifiedAt: row.email_verified_at ? row.email_verified_at.toISOString() : null,
    roles: row.roles ?? [],
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}
