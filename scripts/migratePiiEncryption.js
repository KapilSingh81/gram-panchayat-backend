import { QueryTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { encryptPii, decryptPii, hashPii } from "../utils/helper.js";

const migrateUserMaster = async (transaction) => {
    await dbConnect.query(
        `
        ALTER TABLE "user_master"
            ALTER COLUMN "phoneNumber" TYPE VARCHAR(255),
            ALTER COLUMN "aadharNumber" TYPE VARCHAR(255),
            ADD COLUMN IF NOT EXISTS "aadharHash" VARCHAR(64);
        `,
        { transaction }
    );

    // Drop legacy unique index on plaintext aadharNumber if present.
    const legacyIndexes = await dbConnect.query(
        `
        SELECT indexname
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND tablename = 'user_master'
          AND indexdef ILIKE '%UNIQUE%'
          AND indexdef ILIKE '%aadharNumber%';
        `,
        { type: QueryTypes.SELECT, transaction }
    );
    for (const { indexname } of legacyIndexes) {
        await dbConnect.query(`DROP INDEX IF EXISTS "${indexname}";`, { transaction });
    }

    const rows = await dbConnect.query(
        `SELECT "id", "phoneNumber", "aadharNumber", "aadharHash" FROM "user_master";`,
        { type: QueryTypes.SELECT, transaction }
    );

    let updatedCount = 0;
    for (const row of rows) {
        const plainPhone = row.phoneNumber ? decryptPii(row.phoneNumber) : null;
        const nextPhone = plainPhone ? encryptPii(plainPhone) : row.phoneNumber;

        const plainAadhar = row.aadharNumber ? decryptPii(row.aadharNumber) : null;
        const nextAadhar = plainAadhar ? encryptPii(plainAadhar) : row.aadharNumber;
        const nextAadharHash = plainAadhar ? hashPii(plainAadhar) : null;

        if (
            nextPhone !== row.phoneNumber ||
            nextAadhar !== row.aadharNumber ||
            nextAadharHash !== row.aadharHash
        ) {
            await dbConnect.query(
                `
                UPDATE "user_master"
                SET "phoneNumber" = :phoneNumber,
                    "aadharNumber" = :aadharNumber,
                    "aadharHash" = :aadharHash
                WHERE "id" = :id;
                `,
                {
                    replacements: {
                        id: row.id,
                        phoneNumber: nextPhone,
                        aadharNumber: nextAadhar,
                        aadharHash: nextAadharHash,
                    },
                    transaction,
                }
            );
            updatedCount += 1;
        }
    }

    await dbConnect.query(
        `
        CREATE UNIQUE INDEX IF NOT EXISTS "user_master_aadhar_hash"
        ON "user_master" ("aadharHash")
        WHERE ("is_deleted" = false);
        `,
        { transaction }
    );

    return { total: rows.length, updated: updatedCount };
};

const migrateSpocMaster = async (transaction) => {
    const [{ exists }] = await dbConnect.query(
        `SELECT to_regclass('public.spoc_master') IS NOT NULL AS "exists";`,
        { type: QueryTypes.SELECT, transaction }
    );
    if (!exists) return { total: 0, updated: 0 };

    await dbConnect.query(
        `ALTER TABLE "spoc_master" ALTER COLUMN "phoneNumber" TYPE VARCHAR(255);`,
        { transaction }
    );

    const rows = await dbConnect.query(
        `SELECT "id", "phoneNumber" FROM "spoc_master";`,
        { type: QueryTypes.SELECT, transaction }
    );

    let updatedCount = 0;
    for (const row of rows) {
        const plainPhone = row.phoneNumber ? decryptPii(row.phoneNumber) : null;
        const nextPhone = plainPhone ? encryptPii(plainPhone) : row.phoneNumber;

        if (nextPhone !== row.phoneNumber) {
            await dbConnect.query(
                `UPDATE "spoc_master" SET "phoneNumber" = :phoneNumber WHERE "id" = :id;`,
                { replacements: { id: row.id, phoneNumber: nextPhone }, transaction }
            );
            updatedCount += 1;
        }
    }

    return { total: rows.length, updated: updatedCount };
};

const run = async () => {
    try {
        await dbConnect.authenticate();
        const result = await dbConnect.transaction(async (transaction) => {
            const users = await migrateUserMaster(transaction);
            const spocs = await migrateSpocMaster(transaction);
            return { users, spocs };
        });
        console.log("PII encryption migration completed:", JSON.stringify(result));
        await dbConnect.close();
        process.exit(0);
    } catch (err) {
        console.error("PII encryption migration failed:", err.message);
        await dbConnect.close();
        process.exit(1);
    }
};

run();
