import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { resolveVerifyCredentials } from '../.container/dev-login.mjs';

test('verification credentials prefer process env, then a temporary env file, then config', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'logicx-dev-env-'));
    const envFile = path.join(directory, '.env');
    try {
        writeFileSync(envFile, 'LOGICX_VERIFY_USER=file-user\nLOGICX_VERIFY_PASSWORD=file-password\n');
        const fileEnv = parseEnv(readFileSync(envFile, 'utf8'));
        const config = { admin_email: 'config-user', admin_password: 'config-password' };

        assert.deepEqual(resolveVerifyCredentials({
            LOGICX_VERIFY_USER: 'process-user', LOGICX_VERIFY_PASSWORD: 'process-password',
        }, fileEnv, config), { usr: 'process-user', pwd: 'process-password' });
        assert.deepEqual(resolveVerifyCredentials({}, fileEnv, config), {
            usr: 'file-user', pwd: 'file-password',
        });
        assert.deepEqual(resolveVerifyCredentials({}, {}, config), {
            usr: 'config-user', pwd: 'config-password',
        });
        assert.throws(() => resolveVerifyCredentials({}, {}, {}), /LOGICX_VERIFY_USER.*LOGICX_VERIFY_PASSWORD/);
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});
