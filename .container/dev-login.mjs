export function resolveVerifyCredentials(processEnv, fileEnv, config) {
    const usr = processEnv.LOGICX_VERIFY_USER || fileEnv.LOGICX_VERIFY_USER || config.admin_email;
    const pwd = processEnv.LOGICX_VERIFY_PASSWORD || fileEnv.LOGICX_VERIFY_PASSWORD || config.admin_password;
    if (!usr || !pwd) {
        throw Error('Set LOGICX_VERIFY_USER and LOGICX_VERIFY_PASSWORD in the repository .env or process environment');
    }
    return { usr, pwd };
}
