ARG FRAPPE_IMAGE=frappe/erpnext:v16.60.0@sha256:0a05a56123efb2be47e429d440d07f369ed34c7a2de302e0ae7389d163867b30
FROM ${FRAPPE_IMAGE}
USER frappe
WORKDIR /home/frappe/frappe-bench
COPY --chown=frappe:frappe entrypoint.sh /opt/logicx/entrypoint.sh
COPY --chown=frappe:frappe initialize-site.py /opt/logicx/initialize-site.py
COPY --chown=frappe:frappe release_init.py /opt/logicx/release_init.py
ENTRYPOINT ["/bin/sh", "/opt/logicx/entrypoint.sh"]
CMD ["bench", "start"]
