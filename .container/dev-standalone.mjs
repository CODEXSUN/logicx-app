import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseEnv } from 'node:util';
import { resolveVerifyCredentials } from './dev-login.mjs';

const root = path.resolve(import.meta.dirname, '..');
const [command, profile] = process.argv.slice(2);
const sharedPostgres = profile === '--cx-frappe-pg';
const shared = profile === '--cx-frappe' || sharedPostgres;
const project = shared ? 'cx-frappe' : 'cx-infra';
const networkName = shared ? 'cx-network' : 'cxapp-network';
const directory = path.join(root, '.cxship', sharedPostgres ? 'cx-frappe-pg-development' :
    shared ? 'cx-frappe-development' : 'standalone-development');
const configPath = path.join(directory, 'config.json');
const versions = JSON.parse(readFileSync(path.join(import.meta.dirname, 'dev-versions.json')));
const image = shared ? 'frappe:v1' : 'logicx-dev-runtime:standalone-' + versions.frappe.slice(0, 12) + '-' + versions.erpnext.slice(0, 12);
const redisContainer = shared ? 'cx-redis' : 'cxapp-redis';
const origin = shared ? 'http://127.0.0.1:7450' : 'http://127.0.0.1:4445';
const realtimeOrigin = shared ? origin : 'http://127.0.0.1:4446';
const database = 'logicx_dev';
const redisDatabases = [10, 11];
const marker = '__logicx_dev_owner__';

if (!['setup', 'start', 'stop', 'verify', 'assets'].includes(command) ||
    (profile && !shared) || process.argv.length > 4) {
    throw Error('Usage: node .container/dev-standalone.mjs setup|start|stop|verify|assets [--cx-frappe|--cx-frappe-pg]');
}

const envPath = path.join(root, '.env');
const settings = existsSync(envPath) ? parseEnv(readFileSync(envPath, 'utf8')) : {};
if (!shared && !settings.DB_PASSWORD) throw Error('Set DB_PASSWORD in the repository .env');

function docker(args, options = {}) {
    try {
        return execFileSync('docker', args, {
            cwd: root, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...options,
        })?.trim();
    } catch {
        throw Error('Docker operation failed: ' + args.slice(0, Math.min(2, args.length)).join(' '));
    }
}

if (process.env.DOCKER_HOST || docker(['context', 'show']) !== 'desktop-linux') {
    throw Error('Select the local Docker Desktop Linux engine');
}

function compose(args, options) {
    const file = shared ? 'compose.cx-frappe.yml' : 'compose.standalone.yml';
    return docker(['compose', '-p', project, '-f', '.container/' + file, ...args], {
        env: {
            ...process.env,
            LOGICX_POSTGRES_PASSWORD: settings.DB_PASSWORD,
            LOGICX_DEV_IMAGE: image,
            LOGICX_DEV_CONFIG: configPath.replaceAll('\\', '/'),
        },
        ...options,
    });
}

function redis(db, ...args) {
    return docker(['exec', redisContainer, 'sh', '-c',
        'export REDISCLI_AUTH="$REDIS_PASSWORD"; exec redis-cli -e --raw "$@"',
        'redis-cli', '-n', String(db), ...args]);
}

function startFrappe() {
    const container = compose(['ps', '-a', '-q', 'frappe']);
    const args = ['up', '-d', '--no-build'];
    if (container) {
        const attached = JSON.parse(docker(['inspect', '--format', '{{json .NetworkSettings.Networks}}', container]));
        const network = docker(['network', 'inspect', '--format', '{{.Id}}', networkName]);
        if (attached[networkName]?.NetworkID !== network) {
            console.log('Recreating the Frappe container on ' + networkName + '.');
            if (!shared) compose(['up', '-d', '--wait', 'postgres'], { stdio: 'inherit' });
            args.push('--force-recreate', '--no-deps');
        }
    }
    compose([...args, 'frappe', ...(shared ? ['proxy'] : [])], { stdio: 'inherit' });
}

function postgres(sql) {
    if (sharedPostgres) {
        return docker(['exec', '-i', 'cx-postgres', 'sh', '-c',
            'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -At -U "$POSTGRES_USER" -d postgres'],
        { input: sql });
    }
    return compose(['exec', '-T', 'postgres', 'sh', '-c',
        'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -At -U postgres -d postgres'],
    { input: sql });
}

function mariaDb(sql) {
    return docker(['exec', '-i', 'cx-mariadb', 'sh', '-c',
        'export MYSQL_PWD="$MARIADB_ROOT_PASSWORD"; exec mariadb --batch --skip-column-names -u root'],
    { input: sql });
}

function prepareMariaDb(config) {
    const existing = mariaDb(`
        SELECT COUNT(*) FROM mysql.user WHERE User='logicx_dev' AND Host='%';
        SELECT COUNT(*) FROM mysql.user WHERE User='logicx_dev' AND Host='%'
            AND authentication_string=PASSWORD('${config.db_password}');
        SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name='logicx_dev';
    `).split(/\r?\n/);
    const [user, owned, schema] = existing.map(Number);
    if ((user || schema) && !owned) throw Error('MariaDB database or account has a different owner');
    if (!user) mariaDb(`CREATE USER 'logicx_dev'@'%' IDENTIFIED BY '${config.db_password}';`);
    if (!schema) mariaDb('CREATE DATABASE logicx_dev CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;');
    mariaDb("GRANT ALL PRIVILEGES ON `logicx\\_dev`.* TO 'logicx_dev'@'%';");
}

function loadConfig() {
    if (!existsSync(configPath)) throw Error('Run setup first');
    const config = JSON.parse(readFileSync(configPath));
    if (!/^[a-f0-9-]{36}$/.test(config.installation) ||
        !/^[a-f0-9]{64}$/.test(config.db_password) ||
        !/^[a-f0-9]{64}$/.test(config.redis_password) ||
        config.redis_user !== 'logicx_dev_' + config.installation.slice(0, 8)) {
        throw Error('Invalid standalone installation identity');
    }
    return config;
}

function prepareRedis(config) {
    for (const db of redisDatabases) {
        const owner = redis(db, 'GET', marker);
        if (owner !== config.installation && (owner || redis(db, 'DBSIZE') !== '0')) {
            throw Error('Redis DB ' + db + ' is already occupied or has a different owner');
        }
        if (!owner && redis(db, 'SET', marker, config.installation, 'NX') !== 'OK') {
            throw Error('Redis reservation changed');
        }
    }
    const hash = createHash('sha256').update(config.redis_password).digest('hex');
    const permissions = [
        '~logicx_dev|*', '~None|*', '~rq:*', '~frappe:*', '~bench:*', '~logicx*',
        '~home-frappe-frappe-bench:*', '~assets_json', '~socketio_auth_secret', '&events', '&rq:*', '&logicx*',
        '&__redis__:invalidate', '&clear_persistent_cache',
        '+@all', '-@admin', '+client|list', '-flushall', '-flushdb', '-swapdb', '-migrate',
        '-restore', '-select', '+select|10', '+select|11',
    ];
    if (redis(0, 'ACL', 'SETUSER', config.redis_user, 'reset', 'on', '#' + hash, ...permissions) !== 'OK') {
        throw Error('Could not configure the LogicX Redis account');
    }
    for (const db of redisDatabases) {
        if (redis(0, 'ACL', 'DRYRUN', config.redis_user, 'SELECT', String(db)) !== 'OK') {
            throw Error('LogicX Redis database selection failed');
        }
    }
}

function preparePostgres(config) {
    const tag = 'logicx-dev:' + config.installation;
    const role = postgres("SELECT coalesce(shobj_description(oid, 'pg_authid'), '-') FROM pg_roles WHERE rolname='logicx_dev';");
    if (role && role !== tag) throw Error('PostgreSQL role already exists with a different owner');
    if (!role) {
        postgres(`BEGIN; CREATE ROLE logicx_dev LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '${config.db_password}'; COMMENT ON ROLE logicx_dev IS '${tag}'; COMMIT;`);
    }
    const dbOwner = postgres("SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname='logicx_dev';");
    if (dbOwner && dbOwner !== database) throw Error('PostgreSQL database has a different owner');
    if (!dbOwner) postgres('CREATE DATABASE logicx_dev OWNER logicx_dev;');
}

function verifySinglePort() {
    const containers = compose(['ps', '-q']).split(/\s+/).filter(Boolean);
    const ports = docker(['inspect', '--format', '{{json .NetworkSettings.Ports}}', ...containers]);
    const bindings = ports.trim().split(/\r?\n/).flatMap(line =>
        Object.values(JSON.parse(line)).flatMap(bindings => bindings || []));
    if (bindings.length !== 1 || bindings[0].HostIp !== '127.0.0.1' || bindings[0].HostPort !== '7450') {
        throw Error('cx-frappe must publish only 127.0.0.1:7450');
    }
}

async function verifyRealtimeUpgrade(open, site) {
    if (!open.upgrades.includes('websocket')) throw Error('WebSocket upgrade was not offered');
    const url = new URL('/socket.io/', realtimeOrigin);
    url.protocol = 'ws:';
    url.search = new URLSearchParams({ EIO: '4', transport: 'websocket', sid: open.sid });
    const socket = new WebSocket(url);
    try {
        await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(Error('Socket.IO namespace connection timed out')), 10000);
            const finish = error => { clearTimeout(timer); error ? reject(error) : resolve(); };
            socket.onopen = () => socket.send('2probe');
            socket.onerror = () => finish(Error('WebSocket upgrade failed'));
            socket.onclose = () => finish(Error('Realtime connection closed before verification'));
            socket.onmessage = ({ data }) => {
                if (data === '3probe') {
                    socket.send('5');
                    socket.send('40/' + site + ',');
                } else if (data.startsWith('40/' + site + ',')) {
                    finish();
                } else if (data.startsWith('44')) {
                    finish(Error('Frappe rejected the authenticated Socket.IO namespace'));
                } else if (data === '2') {
                    socket.send('3');
                }
            };
        });
    } finally {
        socket.close();
    }
}

async function verify(config) {
    let result;
    for (let attempt = 0; attempt < 45; attempt++) {
        try {
            const ping = await fetch(origin + '/api/method/ping', { signal: AbortSignal.timeout(2000) });
            if (ping.ok) {
                result = JSON.parse(compose(['exec', '-T', 'frappe', '/bin/bash', '/opt/logicx/dev-entrypoint.sh', 'verify']));
                break;
            }
        } catch {}
        await delay(2000);
    }
    if (!result) throw Error('Bench web server, database, scheduler, or workers did not become ready');
    if (shared && !sharedPostgres && result.database !== 'mariadb') throw Error('Expected the shared MariaDB server');
    if ((!shared || sharedPostgres) && !String(result.postgresVersion).startsWith('19.')) {
        throw Error('Expected PostgreSQL 19');
    }
    if (sharedPostgres && result.databaseHost !== 'cx-postgres') throw Error('Expected the shared PostgreSQL server');
    if (shared) verifySinglePort();
    const credentials = resolveVerifyCredentials(process.env, settings, config);
    const login = await fetch(origin + '/api/method/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
        signal: AbortSignal.timeout(10000),
    });
    if (!login.ok) throw Error('Development login failed');
    const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
    const get = resource => fetch(origin + resource, {
        headers: { Cookie: cookie }, signal: AbortSignal.timeout(10000),
    });
    const page = await get('/logicx-app');
    const asset = (await page.text()).match(/src=["'](\/assets\/logicx_app\/frontend\/assets\/[^"']+\.js)["']/)?.[1];
    if (!page.ok || !asset) throw Error('Authenticated LogicX page or asset reference is missing');
    const javascript = await get(asset);
    if (!javascript.ok || !javascript.headers.get('content-type')?.includes('javascript')) {
        throw Error('LogicX JavaScript asset did not load');
    }
    for (const doctype of ['LogicX Product', 'General Master', 'Line Master']) {
        const response = await get('/api/resource/' + encodeURIComponent(doctype) + '?limit_page_length=1');
        if (!response.ok || !Array.isArray((await response.json()).data)) {
            throw Error('Authenticated API check failed for ' + doctype);
        }
    }
    const realtime = await fetch(realtimeOrigin + '/socket.io/?EIO=4&transport=polling', {
        headers: shared ? { Cookie: cookie, 'Sec-Fetch-Site': 'same-origin' } : { Cookie: cookie, Origin: origin },
        signal: AbortSignal.timeout(10000),
    });
    const packet = await realtime.text();
    if (!realtime.ok || !packet.startsWith('0{')) throw Error('Realtime handshake failed');
    if (shared) await verifyRealtimeUpgrade(JSON.parse(packet.slice(1)), config.site);
    console.log(JSON.stringify({ ...result, login: true, logicxPage: true, javascript: true, docTypeApis: 3,
        realtime: true, ...(shared ? { publishedPort: 7450, websocketUpgrade: true } : {}) }, null, 2));
}

if (command === 'setup') {
    if (!existsSync(configPath)) {
        if (redis(0, 'PING') !== 'PONG') throw Error('Existing Redis is unavailable');
        for (const db of redisDatabases) {
            if (redis(db, 'DBSIZE') !== '0') throw Error('Expected an empty Redis DB ' + db);
        }
        const installation = randomUUID();
        mkdirSync(directory, { recursive: true });
        writeFileSync(configPath, JSON.stringify({
            installation, database, db_user: database, db_password: randomBytes(32).toString('hex'),
            db_type: shared && !sharedPostgres ? 'mariadb' : 'postgres',
            ...(sharedPostgres ? { db_host: 'cx-postgres' } : {}),
            redis_host: redisContainer, redis_user: 'logicx_dev_' + installation.slice(0, 8),
            redis_password: randomBytes(32).toString('hex'), redis_cache_db: 10, redis_queue_db: 11,
            site: 'logicx.localhost', admin_email: 'admin@tenant.com',
            admin_password: settings.LOGICX_ADMIN_PASSWORD || randomBytes(24).toString('base64url'),
        }, null, 2), { mode: 0o600, flag: 'wx' });
    }
    const config = loadConfig();
    if (sharedPostgres) {
        preparePostgres(config);
    } else if (shared) {
        prepareMariaDb(config);
    } else {
        compose(['up', '-d', '--wait', 'postgres'], { stdio: 'inherit' });
        preparePostgres(config);
    }
    const output = shared
        ? ['--output', 'type=image,name=' + image + ',compression=zstd,compression-level=1']
        : ['-t', image];
    docker(['build', '-f', '.container/Dockerfile-frappe', ...output, '.'], { stdio: 'inherit' });
    prepareRedis(config);
    compose(['run', '--rm', '--no-deps', '--entrypoint', '/bin/bash', 'frappe', '-c',
        'test -f .logicx-ready.json || exec /bin/bash /opt/logicx/dev-entrypoint.sh init'], { stdio: 'inherit' });
    startFrappe();
    await verify(config);
} else if (command === 'start') {
    const config = loadConfig();
    prepareRedis(config);
    startFrappe();
    await verify(config);
} else if (command === 'stop') {
    compose(['stop', ...(shared ? ['proxy', 'frappe'] : ['frappe', 'postgres'])], { stdio: 'inherit' });
} else if (command === 'assets') {
    compose(['exec', '-T', '-u', 'frappe', 'frappe', '/bin/bash', '/opt/logicx/dev-entrypoint.sh', 'assets'], { stdio: 'inherit' });
} else {
    await verify(loadConfig());
}
