/**
 * Builds `col = $n` assignments for an UPDATE statement.
 *
 * Column names are supplied exclusively by repository code (never by request
 * input); values are always parameterized.
 */
export function buildUpdateSet(
  assignments: Array<{ column: string; value: unknown }>,
): { clause: string; values: unknown[] } {
  const clause = assignments.map((assignment, index) => `${assignment.column} = $${index + 1}`).join(', ');
  return { clause, values: assignments.map((assignment) => assignment.value) };
}
