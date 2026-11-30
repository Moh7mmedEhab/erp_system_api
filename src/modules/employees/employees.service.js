import { buildPaginationMeta } from '../../utils/http.js';
import { toPageRequest } from '../../utils/pagination.js';
import * as employeeRepository from './employees.repositories.js';
import { employeesErrors } from './employees.errors.js';
export function toPublicEmployee(row, includeCompensation = true) {
    const employee = {
        id: row.id,
        name: row.name,
        phone: row.phone,
        email: row.email,
        contractSince: row.contract_since,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
    };
    if (includeCompensation) {
        employee.salary = row.salary;
    }
    return employee;
}
export async function createEmployee(input) {
    const row = await employeeRepository.insertEmployee({
        name: input.name,
        phone: input.phone,
        email: input.email,
        salary: input.salary,
        contractSince: input.contract_since,
    });
    return toPublicEmployee(row, true);
}
export async function getEmployee(id, includeCompensation = true) {
    const row = await employeeRepository.findEmployeeById(id);
    if (!row)
        throw employeesErrors.notFound(id);
    return toPublicEmployee(row, includeCompensation);
}
export async function listEmployees(query, includeCompensation = true) {
    const page = toPageRequest(query.page, query.limit);
    const { rows, total } = await employeeRepository.listEmployees({
        q: query.q ?? null,
        email: query.email ?? null,
        contractFrom: query.contract_from ?? null,
        contractTo: query.contract_to ?? null,
        sortBy: query.sort_by,
        sortOrder: query.sort_order,
        limit: page.limit,
        offset: page.offset,
    });
    return {
        items: rows.map((row) => toPublicEmployee(row, includeCompensation)),
        meta: buildPaginationMeta(page.page, page.limit, total),
    };
}
export async function updateEmployee(id, input) {
    const assignments = [];
    if (input.name !== undefined)
        assignments.push({ column: 'name', value: input.name });
    if (input.phone !== undefined)
        assignments.push({ column: 'phone', value: input.phone });
    if (input.email !== undefined)
        assignments.push({ column: 'email', value: input.email });
    if (input.salary !== undefined)
        assignments.push({ column: 'salary', value: input.salary });
    if (input.contract_since !== undefined) {
        assignments.push({ column: 'contract_since', value: input.contract_since });
    }
    const row = await employeeRepository.updateEmployee(id, assignments);
    if (!row)
        throw employeesErrors.notFound(id);
    return toPublicEmployee(row, true);
}
export async function deleteEmployee(id) {
    const deleted = await employeeRepository.deleteEmployee(id);
    if (!deleted)
        throw employeesErrors.notFound(id);
}
