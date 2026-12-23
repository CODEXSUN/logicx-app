ARG BENCH_IMAGE=frappe/bench:v5.32.0@sha256:f0c2dc6542ae8650ba2a591dad0ff801563c04cc87bb74b1ca99548b8f2e8dd2
FROM ${BENCH_IMAGE}
USER root
RUN mkdir -p /home/frappe/logicx-data && chown frappe:frappe /home/frappe/logicx-data
USER frappe
WORKDIR /home/frappe
COPY --chown=frappe:frappe entrypoint.sh /opt/logicx/entrypoint.sh
COPY --chown=frappe:frappe initialize-site.py /opt/logicx/initialize-site.py
COPY --chown=frappe:frappe release_init.py /opt/logicx/release_init.py
ENTRYPOINT ["/bin/sh", "/opt/logicx/entrypoint.sh"]
CMD ["bench", "start"]
