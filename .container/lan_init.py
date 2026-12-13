"""One-shot creation and verification for the LogicX LAN site."""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
from urllib.parse import quote

BENCH = Path('/home/frappe/frappe-bench')
SITE = 'logicx.localhost'


def configuration(values: dict) -> dict:
    required = ('installation', 'database_user', 'database_password', 'redis_user', 'redis_password', 'admin_password')
    if any(not isinstance(values.get(key), str) or not values[key] for key in required):
        raise ValueError('Incomplete private site configuration')
    if values.get('database') != 'logicx_app_db' or values.get('database_user') != 'cx_app' or values.get('site') != SITE:
        raise ValueError('Unexpected LogicX installation identity')
    if values.get('redis_cache_db') != int(os.environ.get('LOGICX_REDIS_CACHE_DB', '12')):
        raise ValueError('Unexpected LogicX cache database')
    if values.get('redis_queue_db') != int(os.environ.get('LOGICX_REDIS_QUEUE_DB', '13')):
        raise ValueError('Unexpected LogicX queue database')
    user = quote(values['redis_user'], safe='')
    password = quote(values['redis_password'], safe='')
    redis = f'redis://{user}:{password}@cx-redis:6379'
    bind = os.environ.get('LOGICX_LAN_BIND', '192.168.1.200')
    port = os.environ.get('LOGICX_LAN_PORT', '28400')
    return {
        'db_type': 'postgres', 'db_host': values['database_host'], 'db_port': values['database_port'],
        'db_name': values['database'], 'db_user': values['database_user'],
        'db_password': values['database_password'],
        'redis_cache': f'{redis}/{values["redis_cache_db"]}',
        'redis_queue': f'{redis}/{values["redis_queue_db"]}',
        'redis_socketio': f'{redis}/{values["redis_queue_db"]}',
        'socketio_port': 9000, 'serve_default_site': True,
        'default_site': SITE, 'host_name': f'http://{bind}:{port}',
        'developer_mode': 0,
    }


def initialize() -> None:
    secret = Path(os.environ.get('LOGICX_INSTALL_CONFIG', '/tmp/logicx-install.json'))
    values = json.loads(secret.read_text())
    config = configuration(values)
    sites = BENCH / 'sites'
    site = sites / SITE
    if site.exists():
        raise RuntimeError('Existing site found; preserve it and inspect ownership')
    sites.mkdir(parents=True, exist_ok=True)
    os.umask(0o077)
    (sites / 'common_site_config.json').write_text(json.dumps(config, indent=2))
    (sites / 'common_site_config.json').chmod(0o600)
    (sites / 'apps.txt').write_text('frappe\nerpnext\nlogicx_app\n')
    (sites / 'currentsite.txt').write_text(SITE + '\n')
    assets = Path('/opt/logicx/built-assets')
    target_assets = sites / 'assets'
    target_assets.mkdir(exist_ok=True)
    for source in assets.iterdir():
        target = target_assets / source.name
        # Docker seeds a new named volume from the image's built-in site assets.
        # Preserve those entries and fill only entries missing from an existing volume.
        if target.exists() or target.is_symlink():
            continue
        if source.is_dir():
            shutil.copytree(source, target)
        else:
            shutil.copy2(source, target)
    import frappe
    from frappe.installer import _new_site
    os.chdir(sites)
    try:
        frappe.init(SITE, sites_path=str(sites), new_site=True)
        _new_site(
            db_name=values['database'], site=SITE, db_type='postgres', db_user=values['database_user'],
            db_password=values['database_password'], db_host=values['database_host'], db_port=values['database_port'],
            setup_db=False, admin_password=values['admin_password'],
            install_apps=['erpnext', 'logicx_app'],
        )
    except BaseException:
        if site.is_dir():
            marker = site / '.logicx-init-incomplete'
            marker.write_text(values['installation'] + '\n')
            marker.chmod(0o600)
        raise
    os.chdir(BENCH)
    (site / 'site_config.json').chmod(0o600)
    frappe.init(site=SITE, sites_path=str(sites))
    frappe.connect()
    from frappe.utils.password import update_password
    user = frappe.get_doc({
        'doctype': 'User', 'email': values['admin_email'], 'first_name': 'LogicX Administrator',
        'enabled': 1, 'user_type': 'System User', 'send_welcome_email': 0,
        'roles': [{'role': 'System Manager'}, {'role': 'Item Manager'}],
    }).insert(ignore_permissions=True)
    update_password(user.name, values['admin_password'])
    frappe.db.set_single_value('System Settings', 'enable_scheduler', 1)
    frappe.db.commit()
    frappe.destroy()
    print('LogicX LAN site installation completed', flush=True)


def main() -> None:
    if os.environ.get('LOGICX_LAN_INIT') == '1':
        initialize()
    else:
        raise ValueError('This module is only for the explicit initial setup')


if __name__ == '__main__':
    main()
