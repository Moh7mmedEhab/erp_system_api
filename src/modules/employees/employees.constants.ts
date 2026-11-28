export const EMPLOYEE_SORT_COLUMNS = {
  name: 'e.name',
  salary: 'e.salary',
  contract_since: 'e.contract_since',
  created_at: 'e.created_at',
  updated_at: 'e.updated_at',
} as const;

export type EmployeeSortKey = keyof typeof EMPLOYEE_SORT_COLUMNS;

export const EMPLOYEE_SORT_KEYS = [
  'name',
  'salary',
  'contract_since',
  'created_at',
  'updated_at',
] as const;
