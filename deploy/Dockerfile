ARG BASE_IMAGE=frappe/build:develop@sha256:85096a2d39b32a6d9a7cc6977fdeeb7fdc551c5ced124c34e26d2e4ac54339f4
FROM ${BASE_IMAGE} AS builder

USER root
RUN mkdir -p /opt/logicx/sources && chown -R frappe:0 /opt/logicx
COPY --chown=frappe:0 .container/dev-versions.json .container/build_dev_bench.py /opt/logicx/
USER frappe
RUN --mount=type=cache,id=logicx-lan-uv,target=/home/frappe/.cache/uv,uid=1000,gid=0 \
    --mount=type=cache,id=logicx-lan-yarn,target=/home/frappe/.cache/yarn,uid=1000,gid=0 \
    UV_LINK_MODE=copy YARN_CACHE_FOLDER=/home/frappe/.cache/yarn python /opt/logicx/build_dev_bench.py
COPY --chown=frappe:0 frontend/ /workspace/logicx-app/frontend/
COPY --chown=frappe:0 logicx_app/ /workspace/logicx-app/logicx_app/
COPY --chown=frappe:0 package.json pyproject.toml README.md license.txt /workspace/logicx-app/
RUN /home/frappe/frappe-bench/env/bin/pip install --no-deps -e /workspace/logicx-app
RUN --mount=type=cache,id=logicx-lan-yarn,target=/home/frappe/.cache/yarn,uid=1000,gid=0 \
    YARN_CACHE_FOLDER=/home/frappe/.cache/yarn yarn install --production=false --network-timeout 120000 \
    --cwd /home/frappe/frappe-bench/apps/frappe/island-toolchain
RUN --mount=type=cache,id=logicx-lan-yarn,target=/home/frappe/.cache/yarn,uid=1000,gid=0 \
    cd /home/frappe/frappe-bench && YARN_CACHE_FOLDER=/home/frappe/.cache/yarn bench build --production
RUN cd /workspace/logicx-app/frontend && npm ci --ignore-scripts --no-audit && npm run build \
    && mkdir -p /home/frappe/frappe-bench/sites/assets/logicx_app \
    && cp -r /workspace/logicx-app/logicx_app/public/frontend/. /home/frappe/frappe-bench/sites/assets/logicx_app/

FROM ${BASE_IMAGE} AS runtime
USER root
COPY --from=builder --chown=root:0 /home/frappe/.nvm/versions/node/v24.22.3/bin/node /usr/local/bin/node
COPY --from=builder --chown=frappe:0 /home/frappe/frappe-bench /home/frappe/frappe-bench
COPY --from=builder --chown=frappe:0 /home/frappe/frappe-bench/sites/assets /opt/logicx/built-assets
COPY --from=builder --chown=frappe:0 /workspace/logicx-app/logicx_app /workspace/logicx-app/logicx_app
COPY --chown=frappe:0 tools/*.py /workspace/logicx-app/tools/
COPY --chown=frappe:0 pyproject.toml README.md license.txt /workspace/logicx-app/
COPY --chown=frappe:0 .container/lan_init.py /opt/logicx/lan_init.py
RUN ln -s /workspace/logicx-app/logicx_app /home/frappe/frappe-bench/apps/logicx_app \
    && test -d /home/frappe/frappe-bench/sites/assets/logicx_app
WORKDIR /home/frappe/frappe-bench
ENV HOME=/home/frappe
USER frappe
CMD ["/bin/bash", "-lc", "bench serve --port 8000"]
