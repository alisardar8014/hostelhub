# HostelHub Database

HostelHub uses MongoDB with Mongoose.

## Database architecture

- Database connection and transaction handling are implemented in `Backend/src/db`.
- Mongoose models are maintained within their respective backend modules.
- Database configuration is managed through backend environment variables.
- The actual database runs in the configured MongoDB deployment.

## Important

Database models are executable backend application code. They remain in
`Backend`; they are not duplicated in this directory.

This directory is reserved for database documentation, operational
instructions, and future database migration or seed assets.
