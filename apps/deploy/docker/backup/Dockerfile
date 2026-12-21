# syntax=docker/dockerfile:1
# check=skip=InvalidDefaultArgInFrom
# The backup image: resticker (scheduled restic backups) with sqlite3 for the online SQLite backup and
# pg_dump for the PostgreSQL backup. Alpine 3.22 of the base ships PostgreSQL 17 as its newest client,
# so the PostgreSQL image stays at major 17 (a test compares the two).
# RESTIC_BASE_IMAGE is the pinned mazzolino/restic image from the env file.
ARG RESTIC_BASE_IMAGE
FROM ${RESTIC_BASE_IMAGE}
RUN apk add --no-cache sqlite postgresql17-client
