#!/bin/sh
# Apply pending database migrations, then start the server.
# Migrations are additive and safe to run on every start; `migrate deploy` never resets data.
set -e
node /opt/prisma-cli/node_modules/prisma/build/index.js migrate deploy
exec node server.js
