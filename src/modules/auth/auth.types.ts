import type { PermissionKey } from '../roles/roles.constants.js';
import type { PublicCustomer, CustomerStatus } from '../customers/customers.types.js';

export interface AuthContext {
  customerId: string;
  email: string;
  status: CustomerStatus;
  roles: string[];
  permissions: Set<PermissionKey>;
}

export interface AuthAccountRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  profile_image: string | null;
  employee_id: string | null;
  status: CustomerStatus;
  email_verified_at: Date | null;
  created_at: Date;
  updated_at: Date;
  roles: string[];
  permissions: string[];
}

export interface AuthenticatedAccount extends PublicCustomer {
  permissions: PermissionKey[];
}

export interface RequestContext {
  ip: string | null;
  userAgent: string | null;
}

export interface LoginResult {
  account: AuthenticatedAccount;
  csrfToken: string;
}

export interface SignupResult {
  account: PublicCustomer;
  /** Only populated outside production when SMTP delivery is not configured. */
  devVerificationToken?: string;
}

export interface ForgotPasswordResult {
  /** Only populated outside production when SMTP delivery is not configured. */
  devResetToken?: string;
}

export interface LoginAuditRow {
  id: string;
  customer_id: string | null;
  attempted_email: string | null;
  success: boolean;
  failure_reason: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: Date;
}
