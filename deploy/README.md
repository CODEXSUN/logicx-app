# LogicX WSL deploy

See [deploy.md](deploy.md) for the manual Ubuntu-26.04 WSL steps. `setup.sh` installs Frappe and ERPNext from explicit version-16 commit pins, LogicX from the required `LOGICX_GIT_REF`, and optional apps only when their switches are enabled. It stops on existing site data or a changed install configuration.
