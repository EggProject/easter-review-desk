# syntax=docker/dockerfile:1
# check=skip=InvalidDefaultArgInFrom
# The backup image: resticker (scheduled restic backups) with sqlite3 for the online backup.
# RESTIC_BASE_IMAGE is the pinned mazzolino/restic image from the env file.
ARG RESTIC_BASE_IMAGE
FROM ${RESTIC_BASE_IMAGE}
RUN apk add --no-cache sqlite
