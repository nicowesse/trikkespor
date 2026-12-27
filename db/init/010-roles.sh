#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 -U postgres -d app \
  -v mig_pw="$(cat /run/secrets/db_migrator_password)" \
  -v app_pw="$(cat /run/secrets/db_app_password)" <<'SQL'
CREATE ROLE migrator LOGIN PASSWORD :'mig_pw';
CREATE ROLE app_rw   LOGIN PASSWORD :'app_pw';
CREATE SCHEMA app AUTHORIZATION migrator;
GRANT USAGE ON SCHEMA app TO app_rw;
ALTER ROLE migrator SET search_path = app, public;
ALTER ROLE app_rw   SET search_path = app, public;
ALTER DEFAULT PRIVILEGES FOR ROLE migrator IN SCHEMA app
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_rw;
ALTER DEFAULT PRIVILEGES FOR ROLE migrator IN SCHEMA app
  GRANT USAGE, SELECT ON SEQUENCES TO app_rw;
SQL