export const CUSTOMER_STATUSES = ['pending', 'active', 'disabled'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export interface CustomerRow {
  id: string;
  name: string;
  email: string;
  profile_image: string | null;
  employee_id: string | null;
  status: CustomerStatus;
  email_verified_at: Date | null;
  created_at: Date;
  updated_at: Date;
  roles: string[];
}

export interface PublicCustomer {
  id: string;
  name: string;
  email: string;
  profileImage: string | null;
  employeeId: string | null;
  status: CustomerStatus;
  emailVerifiedAt: string | null;
  roles: string[];
  createdAt: string;
  updatedAt: string;
}
