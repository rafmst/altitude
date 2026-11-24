# Archived PHP backend

Retained as the source of truth for pre-conversion MySQL upgrades and rollback reference. The active API is Go in `../cmd/api`; this directory is excluded from its Docker build.

To upgrade an older MySQL schema before importing, use the original PHP 8.2+ environment, install Composer dependencies here and run `php bin/migrate` with the old database environment. Do not run these migrations against PostgreSQL.

The retained vendor directory is a local, ignored dependency cache. The current PostgreSQL API parity test is `../tests/contract.php`.
