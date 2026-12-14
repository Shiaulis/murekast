# The backup service: pg_dump and BorgBackup, run once by Railway's cron and exit.
# See docs/backup.md. The app service does not use this file.
#
# pg_dump must be the same major version as the Railway Postgres server or newer:
# it refuses to dump a newer server. Railway Postgres is 18; check with
# `show server_version` and raise PG_MAJOR when Postgres is upgraded.
ARG PG_MAJOR=18
FROM postgres:${PG_MAJOR}-alpine

RUN apk add --no-cache bash borgbackup openssh-client

COPY backup.sh /usr/local/bin/murekast-backup
RUN chmod 755 /usr/local/bin/murekast-backup

# Don't start a database server: run the backup and exit.
ENTRYPOINT []
CMD ["/usr/local/bin/murekast-backup"]
