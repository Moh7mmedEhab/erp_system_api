/**
 * Central permission catalog. Must stay in sync with
 * database/seeds/001_rbac.sql - the seed file is the database source of truth
 * and this constant is the compile-time allowlist used by route definitions and
 * role-permission assignment.
 */
export const PERMISSION_KEYS = [
  'customers:read',
  'customers:create',
  'customers:update',
  'customers:delete',
  'roles:read',
  'roles:create',
  'roles:update',
  'roles:delete',
  'roles:assign',
  'employees:read',
  'employees:create',
  'employees:update',
  'employees:delete',
  'notes:read',
  'notes:create',
  'notes:update',
  'notes:delete',
  'products:read',
  'products:create',
  'products:update',
  'products:delete',
  'services:read',
  'services:create',
  'services:update',
  'services:delete',
  'bills:read',
  'bills:create',
  'bills:update',
  'bills:delete',
  'audit:read',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const SYSTEM_ROLE_NAMES = [
  'admin',
  'manager',
  'accountant',
  'staff',
  'customer',
] as const;

export const ROLE_NAME_PATTERN = /^[a-z][a-z0-9_-]{1,49}$/;

export const ROLE_SORT_COLUMNS = {
  name: 'r.name',
  created_at: 'r.created_at',
  updated_at: 'r.updated_at',
} as const;

export type RoleSortKey = keyof typeof ROLE_SORT_COLUMNS;

export const ROLE_SORT_KEYS = ['name', 'created_at', 'updated_at'] as const;
