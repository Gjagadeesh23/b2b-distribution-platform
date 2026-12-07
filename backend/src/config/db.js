const { Pool } = require("pg");
require("dotenv").config({ path: require("node:path").resolve(__dirname, "../../.env") });

const pool = new Pool(process.env.DATABASE_URL ? {
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000
} : {
    user: process.env.DB_USER || "postgres",
    host: process.env.DB_HOST || "localhost",
    database: process.env.DB_NAME || "b2b_distribution",
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT || 5432)
});

pool.on("connect", () => {
    console.log("Connected to PostgreSQL");
});

pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL error:", error);
});

module.exports = pool;
