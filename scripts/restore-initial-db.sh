#!/usr/bin/env bash
# Called by deploy-server.sh ONLY for the first installation. Existing databases
# require a separate, verified restore procedure, never an automatic --clean.
set -euo pipefail
umask 077
source_dump=${1:?Usage: restore-initial-db.sh <dump> <pg_restore>}
pg_restore=${2:?Specify the pg_restore executable}
fail() { printf '%s\n' "$*" >&2; exit 1; }

[[ -f "$source_dump" && -s "$source_dump" ]] || fail "Копия базы отсутствует или пуста."
[[ -x "$pg_restore" ]] || fail "pg_restore не найден."
if systemctl is-active --quiet nextly-api || systemctl is-active --quiet nextly-bot; then
  fail "Восстановление остановлено: службы Nextly работают. Восстанавливай копию отдельно от боевой базы."
fi

# Do not alter even a previously initialized but empty schema. Fresh deployment
# creates an empty database owned by fitness. Never point an automatic restore at a live schema.
objects=$(sudo -u postgres psql -X -qAt -v ON_ERROR_STOP=1 -d fitness -c \
  "SELECT count(*) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema' AND c.relkind IN ('r','p','m','S','v','f')")
[[ "$objects" == "0" ]] || fail "В fitness уже есть объекты. Нужна отдельная проверенная процедура восстановления."

# The root-run shell opens the protected source and streams it to postgres.
# No world-readable /tmp copies, no copying to a second path, no dump path in pg_restore argv.
toc=$(sudo -u postgres "$pg_restore" --list < "$source_dump") || fail "pg_restore не может прочитать копию."
for table in users profiles food_logs workout_logs; do
  grep -Eq "[[:space:]]TABLE[[:space:]]public[[:space:]]${table}[[:space:]]" <<< "$toc" ||
    fail "В копии нет обязательной таблицы ${table}."
done

# --role makes the app database role own the restored objects. Matching client
# and server versions are required; do not suppress an incompatible SET or any error.
sudo -u postgres "$pg_restore" --single-transaction --exit-on-error --no-owner --no-acl --role=fitness -d fitness < "$source_dump" ||
  fail "Восстановление не выполнено. Проверь версию PostgreSQL и целостность копии; изменения отменены транзакцией."
sudo -u postgres psql -X -qAt -v ON_ERROR_STOP=1 -d fitness -c 'SELECT count(*) FROM public.users' > /dev/null ||
  fail "Копия не прошла итоговую проверку. Не запускай приложение; проверь восстановление вручную."
echo "Первичная копия восстановлена; требуется контроль целостности и ключа HEALTH_KEY."
