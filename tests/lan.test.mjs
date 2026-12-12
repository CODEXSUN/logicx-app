import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertOwner, safeMessage, validateCompose } from '../.container/lan.mjs';

const root = path.resolve(import.meta.dirname, '..');
const composePath = path.join(root, '.container/compose.lan.yml');

test('rendered compose publishes one LAN endpoint and reuses cx-network', t => {
    let version;
    try { version = execFileSync('docker', ['compose', 'version'], { encoding: 'utf8' }); }
    catch { t.skip('Docker Compose is unavailable'); return; }
    assert.match(version, /Docker Compose/);
    const temp = mkdtempSync(path.join(os.tmpdir(), 'logicx-lan-'));
    try {
        const runtime = path.join(temp, 'runtime.env');
        const compose = path.join(temp, 'compose.yml');
        writeFileSync(runtime, 'LOGICX_REDIS_CACHE_DB=12\nLOGICX_REDIS_QUEUE_DB=13\n');
        const source = readFileSync(composePath, 'utf8').replaceAll(
            '/opt/cx-apps/logicx-app/private/runtime.env', runtime.replaceAll('\\', '/'));
        writeFileSync(compose, source);
        const output = execFileSync('docker', ['compose', '--profile', 'setup', '-f', compose, 'config', '--format', 'json'], {
            cwd: root, encoding: 'utf8', env: { ...process.env, LOGICX_IMAGE: 'logicx-app:test',
                LOGICX_LAN_BIND: '192.168.1.200', LOGICX_LAN_PORT: '28400' },
        });
        const model = JSON.parse(output);
        assert.equal(validateCompose(model), true);
        assert.deepEqual(Object.keys(model.services).sort(),
            ['backend', 'init', 'nginx', 'queue-long', 'queue-short', 'scheduler', 'websocket'].sort());
        assert.deepEqual(model.volumes.sites.labels, { 'io.logicx.owner': 'logicx-app' });
        assert.deepEqual(model.volumes.logs.labels, { 'io.logicx.owner': 'logicx-app' });
    } finally { rmSync(temp, { recursive: true, force: true }); }
});

test('compose invariant rejects extra ports, wrong network, and infra services', () => {
    const good = { services: { nginx: { ports: [{ host_ip: '192.168.1.200', published: '28400' }] } },
        networks: { infrastructure: { external: true, name: 'cx-network' } } };
    assert.equal(validateCompose(good), true);
    assert.throws(() => validateCompose({ ...good, services: { ...good.services,
        backend: { ports: [{ host_ip: '0.0.0.0', published: '8000' }] } } }), /only the configured/);
    assert.throws(() => validateCompose({ ...good, networks: { infrastructure: { external: true, name: 'other' } } }), /cx-network/);
    assert.throws(() => validateCompose({ ...good, services: { ...good.services, 'cx-postgres': {} } }), /must not define/);
});

test('ownership mismatches refuse actions without exposing identifiers', () => {
    assertOwner('logicx-app:installation', 'logicx-app:installation', 'database');
    assert.throws(() => assertOwner('other-owner', 'logicx-app:installation', 'database'), /another installation/);
    assert.equal(safeMessage(Error('database password=hidden-value failed'), ['hidden-value']),
        'database password [redacted] failed');
});
