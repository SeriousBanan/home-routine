#!/bin/sh
# Daily pg_dump -> gzip -> rclone copy to Yandex Object Storage.
# Runs once per day when local time passes $BACKUP_TIME; keeps 14 dumps locally.
set -u

KEEP_LOCAL=14

run_backup() {
    stamp="$(date +%Y%m%d_%H%M%S)"
    file="/backups/home_routine_${stamp}.sql.gz"
    echo "[backup] dumping to ${file}"
    if ! pg_dump | gzip -9 > "$file"; then
        echo "[backup] pg_dump failed, removing partial file" >&2
        rm -f "$file"
        return 1
    fi

    if [ -n "$BACKUP_BUCKET" ] && [ -n "$RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID" ]; then
        echo "[backup] uploading to ${BACKUP_BUCKET}/${BACKUP_PREFIX}"
        if ! rclone copy --s3-no-check-bucket \
            "$file" "backup:${BACKUP_BUCKET}/${BACKUP_PREFIX}"; then
            echo "[backup] rclone upload failed (dump kept locally)" >&2
            return 1
        fi
    else
        echo "[backup] Yandex Object Storage credentials not configured; keeping dump locally only" >&2
    fi

    # Prune local dumps, newest KEEP_LOCAL kept.
    ls -1t /backups/home_routine_*.sql.gz 2>/dev/null | tail -n +$((KEEP_LOCAL + 1)) | xargs -r rm -f
    echo "[backup] done"
}

# Wait for postgres to accept connections.
until pg_isready -h "$PGHOST" -U "$PGUSER" -d "$PGDATABASE" >/dev/null 2>&1; do
    echo "[backup] waiting for postgres..."
    sleep 5
done

last_run=""
while true; do
    now_hm="$(date +%H:%M)"
    if [ "$now_hm" = "$BACKUP_TIME" ] || [ "$now_hm" \> "$BACKUP_TIME" ]; then
        today="$(date +%F)"
        if [ "$today" != "$last_run" ]; then
            run_backup || true
            last_run="$today"
        fi
    fi
    sleep 60
done
