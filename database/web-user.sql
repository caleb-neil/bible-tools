-- Creates the read-only user that the website connects as.
-- Runs each time the Docker database starts. The password comes from .env.
\getenv web_password WEB_DB_PASSWORD

CREATE ROLE website LOGIN PASSWORD :'web_password';
ALTER ROLE website SET default_transaction_read_only = on;

GRANT USAGE ON SCHEMA public TO website;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO website;
-- Tables added later by this owner are readable too.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO website;

-- By default every user may create temporary tables.
REVOKE TEMPORARY ON DATABASE :"DBNAME" FROM PUBLIC;
