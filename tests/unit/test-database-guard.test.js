import { describe, expect, it } from 'vitest';
import { assertIsolatedTestDatabase } from '../setup/test-database.js';

describe('test database reset guard', () => {
    it('accepts a local database with a test-specific name', () => {
        const url = 'postgresql://tester:secret@127.0.0.1:5432/erp_system_test';

        expect(assertIsolatedTestDatabase({ nodeEnv: 'test', url })).toBe(url);
    });

    it('rejects a remote database even when its name contains test', () => {
        expect(() => assertIsolatedTestDatabase({
            nodeEnv: 'test',
            url: 'postgresql://tester:secret@db.example.invalid:5432/erp_system_test',
            allowRemote: false,
        })).toThrow(/non-local test database/i);
    });

    it('requires explicit opt-in before resetting a remote test database', () => {
        const url = 'postgresql://tester:secret@db.example.invalid:5432/erp_system_test';

        expect(assertIsolatedTestDatabase({ nodeEnv: 'test', url, allowRemote: true })).toBe(url);
    });

    it('rejects a local database without a test-specific name', () => {
        expect(() => assertIsolatedTestDatabase({
            nodeEnv: 'test',
            url: 'postgresql://tester:secret@127.0.0.1:5432/erp_system',
        })).toThrow(/database name must contain "test"/i);
    });

    it('refuses to reset outside test mode', () => {
        expect(() => assertIsolatedTestDatabase({
            nodeEnv: 'development',
            url: 'postgresql://tester:secret@127.0.0.1:5432/erp_system_test',
        })).toThrow(/NODE_ENV=development/);
    });
});
