#!/usr/bin/env bash
# Nextly on an Ubuntu 24.04 server: first run installs everything, every later run is an update.
#   curl -fsSL https://raw.githubusercontent.com/minion17/Fitness-assist/main/scripts/deploy-server.sh | sudo bash
# The first run stops after creating /opt/nextly/.env: put BOT_TOKEN (and ANTHROPIC_API_KEY) there yourself, run it again.
# An optional /root/restore.dump (a backup from backups/) is loaded once, before the first start.
# Touches nothing outside /opt/nextly, the nextly-* services and one Caddy site (other things on the server stay as they are).
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a  # nothing here may ask a question: the script runs from a pipe
APP=/opt/nextly
IP=$(curl -fsS https://api.ipify.org)
HOST=${NEXTLY_HOST:-${IP//./-}.sslip.io}  # a real HTTPS name for the bare IP, no domain to buy

apt-get update -qq
apt-get install -y -qq git postgresql-16 python3-venv python3-pip caddy curl ca-certificates ffmpeg
node -v 2>/dev/null | grep -q '^v2[2-9]' || { curl -fsSL https://deb.nodesource.com/setup_22.x | bash - ; apt-get install -y -qq nodejs; }
id nextly >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin nextly

git config --global --add safe.directory "$APP"  # the folder belongs to the nextly user after the first run
if [ -d "$APP/.git" ]; then git -C "$APP" pull -q --ff-only; else git clone -q https://github.com/minion17/Fitness-assist "$APP"; fi

if [ ! -f "$APP/.env" ]; then
  PW=$(openssl rand -hex 16)
  sudo -u postgres psql -qc "CREATE ROLE fitness LOGIN PASSWORD '$PW'" -c "CREATE DATABASE fitness OWNER fitness"
  cp "$APP/.env.example" "$APP/.env"
  sed -i "s|^WEBAPP_URL=.*|WEBAPP_URL=https://$HOST|; s|^DATABASE_URL=.*|DATABASE_URL=postgresql+asyncpg://fitness:$PW@localhost:5432/fitness|; s|^CORS_ORIGINS=.*|CORS_ORIGINS=https://$HOST|" "$APP/.env"
fi
# health data in the database is encrypted with this key; made once and never replaced: without it that data can't be read
grep -q '^HEALTH_KEY=.\+' "$APP/.env" || { sed -i '/^HEALTH_KEY=/d' "$APP/.env"; printf '\nHEALTH_KEY=%s\n' "$(openssl rand -base64 32 | tr '+/' '-_')" >> "$APP/.env"; NEW_KEY=1; }
chmod 600 "$APP/.env"
if ! grep -q '^BOT_TOKEN=.\+' "$APP/.env"; then
  chown -R nextly: "$APP"
  echo "Готово наполовину: впиши BOT_TOKEN (и ANTHROPIC_API_KEY, если нужен Некс) в $APP/.env командой  nano $APP/.env  и запусти скрипт ещё раз."
  exit 0
fi

python3 -m venv "$APP/.venv"
"$APP/.venv/bin/pip" install -q -r "$APP/backend/requirements.txt"
# the build writes to a log, not the terminal: vite's live progress lines scramble the screen and leave the shell messy
(cd "$APP/frontend" && npm install --no-fund --no-audit --silent && npm run build >/tmp/nextly-build.log 2>&1) || { tail -30 /tmp/nextly-build.log; exit 1; }

if [ -f /root/restore.dump ] && [ ! -f "$APP/.restored" ]; then
  # the backup comes from the PC's PostgreSQL 17; the server's 16 can't read its file header, the 17 client can
  [ -x /usr/lib/postgresql/17/bin/pg_restore ] || { /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y >/dev/null; apt-get install -y -qq postgresql-client-17; }
  systemctl stop nextly-api nextly-bot 2>/dev/null || true
  cp /root/restore.dump /tmp/restore.dump && chmod 644 /tmp/restore.dump
  # --clean: also fine over tables the app already made. Exit code 1 is expected (a PG17-only SET line), so judge by the data.
  sudo -u postgres /usr/lib/postgresql/17/bin/pg_restore --clean --if-exists --no-owner --no-acl -d fitness /tmp/restore.dump || true
  sudo -u postgres psql -qd fitness -c "GRANT ALL ON ALL TABLES IN SCHEMA public TO fitness; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO fitness"
  # --no-owner leaves the tables to postgres; the app (role fitness) must own them to migrate
  sudo -u postgres psql -qd fitness -c "DO \$\$ DECLARE r record; BEGIN FOR r IN SELECT tablename AS n FROM pg_tables WHERE schemaname='public' LOOP EXECUTE format('ALTER TABLE %I OWNER TO fitness', r.n); END LOOP; FOR r IN SELECT sequencename AS n FROM pg_sequences WHERE schemaname='public' LOOP EXECUTE format('ALTER SEQUENCE %I OWNER TO fitness', r.n); END LOOP; END \$\$;"
  rm /tmp/restore.dump
  [ "$(sudo -u postgres psql -tAd fitness -c 'SELECT count(*) FROM users' 2>/dev/null || echo 0)" -gt 0 ] && touch "$APP/.restored" \
    || { echo "Копия базы не загрузилась — пришли мне вывод выше."; exit 1; }
fi
chown -R nextly: "$APP"
[ -d "$APP/backups" ] && chmod 700 "$APP/backups" && find "$APP/backups" -type f -exec chmod 600 {} +
# the voice-input model (~0.5 GB, once): fetched now, not while someone waits on their first voice message
sudo -H -u nextly timeout 900 "$APP/.venv/bin/python" -c "from faster_whisper import download_model; download_model('small')" >/dev/null 2>&1 \
  || echo "Модель голосового ввода не скачалась сейчас — скачается при первом голосовом."

for svc in api bot; do
  case $svc in api) cmd="$APP/.venv/bin/python -m uvicorn backend.api.main:app --host 127.0.0.1 --port 8000 --proxy-headers --no-access-log";; bot) cmd="$APP/.venv/bin/python -m backend.bot.main";; esac
  cat > /etc/systemd/system/nextly-$svc.service <<UNIT
[Unit]
Description=Nextly $svc
After=network.target postgresql.service

[Service]
User=nextly
WorkingDirectory=$APP
ExecStart=$cmd
Restart=always
UMask=0077
NoNewPrivileges=yes
ProtectHome=yes
ProtectSystem=full
PrivateTmp=yes
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
done
grep -q "$HOST" /etc/caddy/Caddyfile 2>/dev/null || printf '\n%s {\n\treverse_proxy 127.0.0.1:8000\n}\n' "$HOST" >> /etc/caddy/Caddyfile
ufw status 2>/dev/null | grep -q 'Status: active' && ufw allow 80,443/tcp >/dev/null || true

systemctl daemon-reload
systemctl enable --now -q nextly-api nextly-bot
systemctl reload caddy || systemctl restart caddy
systemctl restart nextly-api nextly-bot
for _ in $(seq 30); do curl -fs -o /dev/null "http://127.0.0.1:8000/health" && break; sleep 2; done  # the API takes a while to start
curl -fsS "http://127.0.0.1:8000/health" && echo && echo "Nextly работает: https://$HOST  (логи: journalctl -u nextly-api -u nextly-bot -f)" \
  || journalctl -u nextly-api -n 20 --no-pager
[ -z "${NEW_KEY:-}" ] || echo "ВАЖНО: создан ключ шифрования данных о здоровье. Сохрани копию строки HEALTH_KEY из $APP/.env в менеджере паролей (не в чате): без неё эти данные и резервные копии не прочитать."
for k in OPERATOR_NAME OPERATOR_ADDRESS OPERATOR_EMAIL HOSTING; do grep -q "^$k=.\+" "$APP/.env" || MISSING="${MISSING:-} $k"; done
[ -z "${MISSING:-}" ] || echo "Юридические документы пока не опубликованы. Впиши в $APP/.env:$MISSING, затем: systemctl restart nextly-api nextly-bot"
printf '\033[0m\n'; stty sane 2>/dev/null || true  # a clean prompt after the run
