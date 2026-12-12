import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const OWNER = 'logicx-app';
export const PRIVATE = '/opt/cx-apps/logicx-app/private';
export const MARKER = '__logicx_app_owner__';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configFile = path.join(PRIVATE, 'logicx-install.json');
const composeFile = path.join(root, '.container/compose.lan.yml');
const envFile = path.join(PRIVATE, 'compose.env');
const dbDefaults = [12, 13];

export function assertOwner(actual, expected, subject) {
    if (actual !== expected) throw Error(`${subject} is absent or owned by another installation`);
}

export function safeMessage(error, secrets = []) {
    let message = error instanceof Error ? error.message : String(error);
    for (const secret of secrets.filter(Boolean)) message = message.split(secret).join('[redacted]');
    return message.replace(/(password|token|secret|credential)[^\s:=]*[\s:=]+\S+/ig, '$1 [redacted]');
}
export function validateCompose(model, bind = '192.168.1.200', port = '28400') {
    const published = Object.entries(model.services ?? {}).flatMap(([service, value]) =>
        (value.ports ?? []).map(item => ({ service, item })));
    if (published.length !== 1 || published[0].service !== 'nginx' ||
        published[0].item.host_ip !== bind || String(published[0].item.published) !== String(port)) {
        throw Error('Compose must publish only the configured LAN nginx port');
    }
    if (model.networks?.infrastructure?.name !== 'cx-network' ||
        model.networks?.infrastructure?.external !== true) throw Error('Compose must reuse external cx-network');
    if (Object.keys(model.services ?? {}).some(name => name.startsWith('cx-'))) {
        throw Error('Compose must not define cx-infra services');
    }
    return true;
}

function run(command, args, options = {}) {
    try {
        const output = execFileSync(command, args, { cwd: root, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'], ...options });
        return typeof output === 'string' ? output.trim() : '';
    } catch {
        throw Error('A guarded LAN deployment command failed');
    }
}

function docker(args, options) { return run('docker', args, options); }
function compose(args, options) {
    return docker(['compose', '--env-file', envFile, '-p', OWNER, '-f', composeFile, ...args], options);
}
function redis(db, ...args) {
    return docker(['exec', 'cx-redis', 'sh', '-c',
        'export REDISCLI_AUTH="$REDIS_PASSWORD"; exec redis-cli --raw "$@"', 'redis-cli', '-n', String(db), ...args]);
}
function postgres(sql) {
    return docker(['exec', '-i', 'cx-postgres', 'sh', '-c',
        'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -At -U "$POSTGRES_USER" -d postgres'], { input: sql });
}
function settings() {
    const cache = Number(process.env.LOGICX_REDIS_CACHE_DB ?? dbDefaults[0]);
    const queue = Number(process.env.LOGICX_REDIS_QUEUE_DB ?? dbDefaults[1]);
    const port = Number(process.env.LOGICX_LAN_PORT ?? 28400);
    const bind = process.env.LOGICX_LAN_BIND ?? '192.168.1.200';
    if (!Number.isInteger(cache) || !Number.isInteger(queue) || cache < 1 || queue < 1 || cache === queue ||
        !Number.isInteger(port) || port < 1 || port > 65535 || !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(bind)) {
        throw Error('Invalid LAN port, bind address, or Redis database configuration');
    }
    return { cache, queue, port, bind };
}
function checkHost() {
    if (run('hostname', []) !== 'cxserver') throw Error('LAN setup is allowed only on cxserver');
    docker(['network', 'inspect', 'cx-network']);
    if (!readdirSync('/opt/cx-infra', { withFileTypes: true }).some(entry => entry.isDirectory() &&
        existsSync(path.join('/opt/cx-infra', entry.name, '.env')))) throw Error('Existing cx-infra maintenance environment is missing');
}
function readConfig() {
    if (!existsSync(configFile)) throw Error('Run setup first');
    const config = JSON.parse(readFileSync(configFile, 'utf8'));
    if (config.database !== 'logicx_app' || config.redis_databases?.length !== 2 ||
        !/^[a-f0-9-]{36}$/.test(config.installation) || !/^[a-f0-9]{64}$/.test(config.database_password) ||
        !/^[a-f0-9]{64}$/.test(config.redis_password) || !/^logicx_app_[a-f0-9]{8}$/.test(config.redis_user)) {
        throw Error('Invalid private LogicX installation identity');
    }
    return config;
}
function writePrivate(file, value) { writeFileSync(file, value, { mode: 0o600 }); chmodSync(file, 0o600); }
function prepareRedis(config, cfg = settings(), setupMode = false) {
    if (config.redis_databases[0] !== cfg.cache || config.redis_databases[1] !== cfg.queue) {
        throw Error('Redis database configuration differs from the installation owner record');
    }
    for (const db of config.redis_databases) {
        const owner = redis(db, 'GET', MARKER);
        if (owner && owner !== config.installation) throw Error(`Redis DB ${db} has a different owner`);
        if (!owner && redis(db, 'DBSIZE') !== '0') throw Error(`Redis DB ${db} is occupied`);
        if (!setupMode && !owner) throw Error(`Redis DB ${db} is missing its owner marker`);
        if (!owner && redis(db, 'SET', MARKER, config.installation, 'NX') !== 'OK') throw Error('Redis reservation changed');
    }
    if (!setupMode) return;
    const hash = createHash('sha256').update(config.redis_password).digest('hex');
    const acl = [
        'reset', 'on', '#' + hash, '~*', '&*',
        '+@read', '+@write', '+@string', '+@hash', '+@list', '+@set', '+@sortedset', '+@stream',
        '+@scripting', '+@connection', '+@pubsub', '-@admin', '-@dangerous', '-flushdb', '-flushall',
        '-swapdb', '-migrate', '-restore', '-select', `+select|${cfg.cache}`, `+select|${cfg.queue}`,
    ];
    if (redis(0, 'ACL', 'SETUSER', config.redis_user, ...acl) !== 'OK') throw Error('Could not configure restricted LogicX Redis access');
    for (const db of config.redis_databases) {
        if (redis(0, 'ACL', 'DRYRUN', config.redis_user, 'SELECT', String(db)) !== 'OK') throw Error('Redis database grant failed');
    }
}
function verifyRedis(config) {
    for (const db of config.redis_databases) {
        if (redis(0, 'ACL', 'DRYRUN', config.redis_user, 'SELECT', String(db)) !== 'OK') throw Error('Redis database grant failed');
    }
    if (redis(0, 'ACL', 'DRYRUN', config.redis_user, 'SELECT', '0') === 'OK' ||
        redis(0, 'ACL', 'DRYRUN', config.redis_user, 'FLUSHDB') === 'OK') {
        throw Error('Redis account permissions exceed the LogicX reservation');
    }
}
function preparePostgres(config, create = false) {
    const marker = `logicx-app:${config.installation}`;
    const tag = postgres("SELECT coalesce(shobj_description(oid, 'pg_authid'), '-') FROM pg_roles WHERE rolname='logicx_app';");
    const owner = postgres("SELECT coalesce(pg_get_userbyid(datdba)||':'||coalesce(shobj_description(oid, 'pg_database'), '-'), '-') FROM pg_database WHERE datname='logicx_app';");
    if (create && (tag !== '' || owner !== '')) throw Error('PostgreSQL database or role already exists');
    if (tag && tag !== marker) throw Error('PostgreSQL role has a different owner');
    if (owner && owner !== `logicx_app:${marker}`) throw Error('PostgreSQL database has a different owner');
    if ((!tag || !owner) && !create) throw Error('PostgreSQL database or role is missing');
    if (!tag) postgres(`CREATE ROLE logicx_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '${config.database_password}'; COMMENT ON ROLE logicx_app IS '${marker}';`);
    if (!owner) {
        postgres('CREATE DATABASE logicx_app OWNER logicx_app;');
        postgres(`COMMENT ON DATABASE logicx_app IS '${marker}';`);
    }
}
function preflightPostgres() {
    const role = postgres("SELECT 1 FROM pg_roles WHERE rolname='logicx_app';");
    const database = postgres("SELECT 1 FROM pg_database WHERE datname='logicx_app';");
    if (role || database) throw Error('PostgreSQL database or role already exists');
}
function composeModel(cfg = settings()) {
    const output = compose(['config', '--format', 'json'], { env: {
        ...process.env, LOGICX_LAN_BIND: cfg.bind, LOGICX_LAN_PORT: String(cfg.port),
    }});
    return JSON.parse(output);
}
function currentCommit() { return run('git', ['rev-parse', 'HEAD']); }
function imageName(commit) { return `${OWNER}:${commit.slice(0, 12)}`; }
function writeComposeEnv(commit, cfg = settings()) {
    writePrivate(envFile, `LOGICX_IMAGE=${imageName(commit)}\nLOGICX_LAN_BIND=${cfg.bind}\nLOGICX_LAN_PORT=${cfg.port}\n`);
}
function writeRuntimeEnv(config, cfg = settings()) {
    const values = [`LOGICX_REDIS_CACHE_DB=${cfg.cache}`, `LOGICX_REDIS_QUEUE_DB=${cfg.queue}`,
        `LOGICX_LAN_BIND=${cfg.bind}`, `LOGICX_LAN_PORT=${cfg.port}`];
    writePrivate(path.join(PRIVATE, 'runtime.env'), values.join('\n') + '\n');
    writePrivate(configFile, JSON.stringify(config, null, 2) + '\n');
}
function runBackupFile(args, target) {
    return new Promise((resolve, reject) => {
        const output = spawn('docker', args, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
        const file = createWriteStream(target, { mode: 0o600 });
        output.stdout.pipe(file);
        output.on('error', () => reject(Error('Database backup failed')));
        output.on('close', code => code === 0 ? resolve() : reject(Error('Database backup failed')));
    });
}
export async function backup() {
    const config = readConfig();
    volumeOwnership();
    assertDeploymentOwnership();
    const dir = '/opt/cx-apps/logicx-app/backups';
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    chmodSync(dir, 0o700);
    const stamp = new Date().toISOString().replaceAll(':', '-');
    const dump = path.join(dir, `logicx-${stamp}.dump`);
    const sites = path.join(dir, `logicx-${stamp}-sites.tar.gz`);
    await runBackupFile(['exec', 'cx-postgres', 'sh', '-c',
        'export PGPASSWORD="$POSTGRES_PASSWORD"; exec pg_dump -Fc -U "$POSTGRES_USER" -d logicx_app'], dump);
    try {
        docker(['run', '--rm', '-v', 'logicx-app_sites:/data:ro', '-v', `${dir}:/backup`, 'alpine:3.22',
            'tar', '-czf', `/backup/${path.basename(sites)}`, '-C', '/data', '.']);
    } catch (error) {
        throw Error(`Sites volume backup failed after database dump ${path.basename(dump)}`);
    }
    chmodSync(dump, 0o600);
    chmodSync(sites, 0o600);
    return { dump, sites };
}
async function verify() {
    const model = composeModel();
    validateCompose(model);
    volumeOwnership();
    assertDeploymentOwnership();
    const config = readConfig();
    preparePostgres(config);
    verifyRedis(config);
    const apps = compose(['exec', '-T', 'backend', 'bench', '--site', 'logicx.localhost', 'list-apps']);
    for (const app of ['frappe', 'erpnext', 'logicx_app']) if (!apps.split(/\s+/).includes(app)) throw Error(`Required app is missing: ${app}`);
    const response = await fetch(`http://${settings().bind}:${settings().port}/api/method/ping`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw Error('Published LogicX health endpoint did not respond');
    console.log('LogicX LAN deployment verified');
}
function volumeOwnership() {
    const existing = new Set(docker(['volume', 'ls', '--format', '{{.Name}}']).split(/\s+/).filter(Boolean));
    for (const volume of ['logicx-app_sites', 'logicx-app_logs']) {
        if (!existing.has(volume)) continue;
        const result = docker(['volume', 'inspect', '--format', '{{ index .Labels "io.logicx.owner" }}', volume]);
        if (result !== OWNER) throw Error(`${volume} has a different owner`);
    }
}
function assertDeploymentOwnership() {
    const ids = compose(['ps', '-a', '-q']).split(/\s+/).filter(Boolean);
    for (const id of ids) {
        const owner = docker(['inspect', '--format', '{{ index .Config.Labels "io.logicx.owner" }}', id]);
        assertOwner(owner, OWNER, 'Compose container');
    }
}
function setVolumeLabels() { volumeOwnership(); assertDeploymentOwnership(); }
async function setup() {
    checkHost();
    const cfg = settings();
    if (existsSync(configFile)) {
        const config = readConfig();
        preparePostgres(config);
        prepareRedis(config, cfg, true);
        volumeOwnership();
        assertDeploymentOwnership();
    } else {
        preflightPostgres();
        if (redis(0, 'PING') !== 'PONG') throw Error('Existing Redis is unavailable');
        for (const db of [cfg.cache, cfg.queue]) if (redis(db, 'DBSIZE') !== '0') throw Error(`Redis DB ${db} is occupied`);
        setVolumeLabels();
        const config = {
            installation: randomUUID(), database: 'logicx_app',
            database_password: randomBytes(32).toString('hex'),
            redis_user: 'logicx_app_' + randomUUID().slice(0, 8),
            redis_password: randomBytes(32).toString('hex'), redis_databases: [cfg.cache, cfg.queue],
            admin_email: 'admin@logicx.local', admin_password: randomBytes(24).toString('base64url'),
            site: 'logicx.localhost',
        };
        if (redis(0, 'ACL', 'GETUSER', config.redis_user)) throw Error('Reserved Redis account name is occupied');
        mkdirSync(PRIVATE, { recursive: true, mode: 0o700 });
        chmodSync(PRIVATE, 0o700);
        writeRuntimeEnv(config, cfg);
        preparePostgres(config, true);
        prepareRedis(config, cfg, true);
    }
    const commit = currentCommit();
    writeComposeEnv(commit, cfg);
    compose(['build', 'backend'], { stdio: 'inherit' });
    compose(['run', '--rm', '--no-deps', 'init'], { stdio: 'inherit' });
    compose(['up', '-d', '--no-build', '--wait'], { stdio: 'inherit' });
    await verify();
}
async function update(commit) {
    if (!/^[a-f0-9]{40}$/.test(commit ?? '')) throw Error('update requires a full pinned commit SHA');
    checkHost();
    const config = readConfig();
    preparePostgres(config);
    verifyRedis(config);
    volumeOwnership();
    assertDeploymentOwnership();
    const previous = readFileSync(envFile, 'utf8').match(/^LOGICX_IMAGE=(.+)$/m)?.[1];
    if (!previous) throw Error('Missing current image pin');
    await backup();
    run('git', ['fetch', 'origin', commit]);
    run('git', ['checkout', '--detach', 'FETCH_HEAD']);
    writeComposeEnv(commit);
    try {
        compose(['build', 'backend'], { stdio: 'inherit' });
        compose(['up', '-d', '--no-build', '--wait'], { stdio: 'inherit' });
        compose(['exec', '-T', 'backend', 'bench', '--site', 'logicx.localhost', 'migrate'], { stdio: 'inherit' });
        await verify();
    } catch {
        writePrivate(envFile, readFileSync(envFile, 'utf8').replace(/^LOGICX_IMAGE=.*$/m, `LOGICX_IMAGE=${previous}`));
        compose(['up', '-d', '--no-build'], { stdio: 'inherit' });
        throw Error('Update failed; previous image restored and database backup retained');
    }
}

export async function main(args = process.argv.slice(2)) {
    const [command, ...rest] = args;
    if (rest.length > 1 || !['setup', 'start', 'stop', 'verify', 'backup', 'update'].includes(command)) {
        throw Error('Usage: node .container/lan.mjs setup|start|stop|verify|backup|update [commit]');
    }
    if (command === 'setup') return setup();
    if (command === 'start') {
        const config = readConfig(); preparePostgres(config); verifyRedis(config);
        volumeOwnership(); assertDeploymentOwnership();
        return compose(['up', '-d', '--no-build', '--wait'], { stdio: 'inherit' });
    }
    if (command === 'stop') { volumeOwnership(); assertDeploymentOwnership(); return compose(['stop'], { stdio: 'inherit' }); }
    if (command === 'verify') return verify();
    if (command === 'backup') return backup();
    return update(rest[0]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch(error => { process.stderr.write(safeMessage(error, [process.env.POSTGRES_PASSWORD, process.env.REDIS_PASSWORD]) + '\n'); process.exitCode = 1; });
}
