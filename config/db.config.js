import { Sequelize } from "sequelize";
import "dotenv/config";

const db = process.env.DB_NAME;
const db_user = process.env.DB_USER;
const db_password = process.env.DB_PASSWORD;
const db_host = process.env.DB_HOST;

export const dbConnect = new Sequelize(
  db,
  db_user,
  db_password,
  {
    host: db_host,
    port: process.env.DB_PORT,
    dialect: "postgres",
    logging: false,
  }
);