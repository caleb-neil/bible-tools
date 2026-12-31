import postgres from 'postgres';

// Read at runtime first: import.meta.env is fixed when the site is built.
const connectionString = process.env.DATABASE_URL ?? import.meta.env.DATABASE_URL;

const sql = postgres(connectionString);

export default sql;