import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { QueryTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_GEOJSON_PATH = path.join(
    __dirname,
    "..",
    "India_GeoJSON_layers",
    "India_GeoJSON",
    "blocks.geojson"
);

const BATCH_SIZE = 2000;

const normalizeName = (name) =>
    String(name || "")
        .trim()
        .toLowerCase()
        .replace(/&/g, "and")
        .replace(/\s+/g, " ");

// Exact known GeoJSON -> sub_district_master mappings where source GeoJSON uses
// "Not Under Any Sub-District" or a minor spelling variant.
const BLOCK_FALLBACK_OVERRIDES = new Map([
    ["5||64||hawalbagh", { blockCode: "2199", subDistrictCode: "330", subDistrictName: "Almora" }],
    ["29||572||bangalore(n)", { blockCode: "504", subDistrictCode: "5542", subDistrictName: "Bengaluru-North" }],
    ["29||572||bangalore(e)", { blockCode: "503", subDistrictCode: "5544", subDistrictName: "Bengaluru-East" }],
    ["29||572||bangalore(s)", { blockCode: "505", subDistrictCode: "5543", subDistrictName: "Bengaluru-South" }],
    ["29||562||hubli", { blockCode: "2252", subDistrictCode: "5475", subDistrictName: "Hubballi" }],
]);

const hasColumn = async (tableName, columnName, transaction) => {
    const rows = await dbConnect.query(
        `
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = :tableName
          AND column_name = :columnName
        LIMIT 1;
        `,
        { replacements: { tableName, columnName }, type: QueryTypes.SELECT, transaction }
    );
    return rows.length > 0;
};

const loadGeoBlocksByStateAndCode = (geojsonPath) => {
    const raw = fs.readFileSync(geojsonPath, "utf8");
    const geojson = JSON.parse(raw);

    if (!Array.isArray(geojson?.features)) {
        throw new Error(`Invalid GeoJSON file: missing features array in ${geojsonPath}`);
    }

    const byStateAndBlockCode = new Map();
    const byStateAndBlockName = new Map();

    for (const feature of geojson.features) {
        const p = feature?.properties || {};
        const stateCode = String(p.STATE_CODE ?? "").trim();
        const blockName = String(p.BLOCK ?? "").trim();
        const blockCode = String(p.BLOCK_CODE ?? "").trim();
        if (!stateCode || !blockName || !blockCode || blockCode === "0") continue;

        const codeKey = `${stateCode}||${blockCode}`;
        if (!byStateAndBlockCode.has(codeKey)) byStateAndBlockCode.set(codeKey, []);
        byStateAndBlockCode.get(codeKey).push(p);

        const nameKey = `${stateCode}||${normalizeName(blockName)}`;
        if (!byStateAndBlockName.has(nameKey)) byStateAndBlockName.set(nameKey, []);
        byStateAndBlockName.get(nameKey).push(p);
    }

    return { byStateAndBlockCode, byStateAndBlockName };
};

const runMigration = async (geojsonPath) => {
    const { byStateAndBlockCode, byStateAndBlockName } = loadGeoBlocksByStateAndCode(geojsonPath);

    return dbConnect.transaction(async (transaction) => {
        await dbConnect.query(
            `
            ALTER TABLE "block_master"
                ADD COLUMN IF NOT EXISTS "subDistrictId" UUID,
                ADD COLUMN IF NOT EXISTS "block_code" VARCHAR(50);
            `,
            { transaction }
        );

        const hasLegacyDistrictId = await hasColumn("block_master", "districtId", transaction);

        const states = await dbConnect.query(`SELECT "id", "stateName", "state_code" FROM "state_master";`, {
            type: QueryTypes.SELECT,
            transaction,
        });
        const districts = await dbConnect.query(`SELECT "id", "stateId", "name", "district_code" FROM "district_master";`, {
            type: QueryTypes.SELECT,
            transaction,
        });
        const subDistricts = await dbConnect.query(`SELECT "id", "districtId", "name", "sub_district_code" FROM "sub_district_master";`, {
            type: QueryTypes.SELECT,
            transaction,
        });
        const blocks = await dbConnect.query(
            hasLegacyDistrictId
                ? `SELECT "id", "name", "districtId", "subDistrictId", "block_code" FROM "block_master";`
                : `SELECT "id", "name", NULL AS "districtId", "subDistrictId", "block_code" FROM "block_master";`,
            { type: QueryTypes.SELECT, transaction }
        );

        const stateById = new Map(states.map((s) => [s.id, s]));
        const districtById = new Map(districts.map((d) => [d.id, d]));

        const subByDistAndCode = new Map();
        const subByDistAndNorm = new Map();
        const subByStateAndCode = new Map();
        for (const sd of subDistricts) {
            const dist = districtById.get(sd.districtId);
            if (sd.sub_district_code) {
                subByDistAndCode.set(`${sd.districtId}||${String(sd.sub_district_code).trim()}`, sd);
                if (dist?.stateId) {
                    subByStateAndCode.set(`${dist.stateId}||${String(sd.sub_district_code).trim()}`, sd);
                }
            }
            subByDistAndNorm.set(`${sd.districtId}||${normalizeName(sd.name)}`, sd);
        }

        const updates = [];
        const unmatched = [];
        let alreadyMappedCount = 0;

        for (const block of blocks) {
            if (block.subDistrictId && block.block_code) {
                alreadyMappedCount += 1;
                continue;
            }

            const district = block.districtId ? districtById.get(block.districtId) : null;
            const state = district ? stateById.get(district.stateId) : null;
            const stateCode = state?.state_code ? String(state.state_code).trim() : "";
            const distCode = district?.district_code ? String(district.district_code).trim() : "";

            let matchedSub = null;
            let matchedBlockCode = block.block_code ? String(block.block_code).trim() : null;

            // 1. Check exact overrides (spelling variants or "Not Under Any Sub-District")
            const overrideKey = `${stateCode}||${distCode}||${normalizeName(block.name)}`;
            const override = BLOCK_FALLBACK_OVERRIDES.get(overrideKey);
            if (override && district) {
                matchedBlockCode = matchedBlockCode || override.blockCode;
                matchedSub =
                    subByDistAndCode.get(`${district.id}||${override.subDistrictCode}`) ||
                    subByDistAndNorm.get(`${district.id}||${normalizeName(override.subDistrictName)}`) ||
                    null;
            }

            // 2. Match via GeoJSON (prioritizing candidates in the block's own district)
            if (!matchedSub && stateCode) {
                const rawCandidates = [
                    ...(matchedBlockCode ? byStateAndBlockCode.get(`${stateCode}||${matchedBlockCode}`) || [] : []),
                    ...(byStateAndBlockName.get(`${stateCode}||${normalizeName(block.name)}`) || []),
                ];

                const isSameDistrict = (p) =>
                    district &&
                    ((distCode && String(p.DIST_CODE ?? "").trim() === distCode) ||
                        normalizeName(p.DISTRICT) === normalizeName(district.name));

                const districtCandidates = rawCandidates.filter(isSameDistrict);
                const orderedCandidates = districtCandidates.length > 0 ? districtCandidates : rawCandidates;

                for (const p of orderedCandidates) {
                    const subCode = String(p.SUBDIST_CODE ?? "").trim();
                    const subName = String(p.SUBDIST ?? "").trim();
                    const validSubCode = subCode && subCode !== "0" && subCode.toUpperCase() !== "NOT AVAILABLE";

                    if (district) {
                        matchedSub =
                            (validSubCode ? subByDistAndCode.get(`${district.id}||${subCode}`) : null) ||
                            (subName ? subByDistAndNorm.get(`${district.id}||${normalizeName(subName)}`) : null) ||
                            null;
                    }
                    if (!matchedSub && districtCandidates.length === 0 && state && validSubCode) {
                        matchedSub = subByStateAndCode.get(`${state.id}||${subCode}`) || null;
                    }
                    if (matchedSub) {
                        matchedBlockCode = matchedBlockCode || String(p.BLOCK_CODE).trim();
                        break;
                    }
                }
            }

            if (!matchedSub) {
                unmatched.push({
                    id: block.id,
                    name: block.name,
                    block_code: block.block_code,
                    districtName: district?.name || null,
                    stateName: state?.stateName || null,
                });
                continue;
            }

            updates.push({
                id: block.id,
                subDistrictId: matchedSub.id,
                block_code: matchedBlockCode,
            });
        }

        if (unmatched.length > 0) {
            throw new Error(
                `Aborting migration: ${unmatched.length} block(s) could not be mapped to a sub-district: ${JSON.stringify(
                    unmatched.slice(0, 10)
                )}`
            );
        }

        for (let i = 0; i < updates.length; i += BATCH_SIZE) {
            const chunk = updates.slice(i, i + BATCH_SIZE);
            await dbConnect.query(
                `
                UPDATE "block_master" AS b
                SET "subDistrictId" = c."subDistrictId",
                    "block_code" = COALESCE(c."block_code", b."block_code"),
                    "updatedAt" = NOW()
                FROM json_to_recordset(:rowsJson) AS c(
                    "id" uuid,
                    "subDistrictId" uuid,
                    "block_code" varchar(50)
                )
                WHERE b."id" = c."id";
                `,
                {
                    replacements: { rowsJson: JSON.stringify(chunk) },
                    transaction,
                }
            );
        }

        const [{ missingSub }] = await dbConnect.query(
            `SELECT COUNT(*)::int AS "missingSub" FROM "block_master" WHERE "subDistrictId" IS NULL;`,
            { type: QueryTypes.SELECT, transaction }
        );
        if (missingSub > 0) {
            throw new Error(`Aborting migration: ${missingSub} block_master rows still have NULL subDistrictId`);
        }

        // Remove legacy districtId dependency from block_master and enforce subDistrictId FK
        await dbConnect.query(
            `
            DROP INDEX IF EXISTS "uq_block_district_name";
            DROP INDEX IF EXISTS "idx_block_district";
            ALTER TABLE "block_master" DROP CONSTRAINT IF EXISTS "block_master_districtId_fkey";
            ALTER TABLE "block_master" DROP COLUMN IF EXISTS "districtId";
            ALTER TABLE "block_master" ALTER COLUMN "subDistrictId" SET NOT NULL;
            CREATE INDEX IF NOT EXISTS "idx_block_sub_district" ON "block_master" ("subDistrictId");
            CREATE UNIQUE INDEX IF NOT EXISTS "uq_block_sub_district_name" ON "block_master" ("subDistrictId", "name");
            `,
            { transaction }
        );

        await dbConnect.query(
            `
            DO $$
            BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM pg_constraint WHERE conname = 'block_master_subDistrictId_fkey'
                ) THEN
                    ALTER TABLE "block_master"
                    ADD CONSTRAINT "block_master_subDistrictId_fkey"
                    FOREIGN KEY ("subDistrictId") REFERENCES "sub_district_master"("id")
                    ON UPDATE CASCADE;
                END IF;
            END $$;
            `,
            { transaction }
        );

        // Backfill user_master.subDistrictId for existing users with blockId
        let usersBackfilled = 0;
        const hasUserSubDistrict = await hasColumn("user_master", "subDistrictId", transaction);
        if (hasUserSubDistrict) {
            const [, meta] = await dbConnect.query(
                `
                UPDATE "user_master" AS u
                SET "subDistrictId" = b."subDistrictId",
                    "updatedAt" = NOW()
                FROM "block_master" AS b
                WHERE u."blockId" = b."id"
                  AND u."subDistrictId" IS NULL;
                `,
                { transaction }
            );
            usersBackfilled = meta?.rowCount ?? 0;
        }

        return {
            totalBlocks: blocks.length,
            alreadyMapped: alreadyMappedCount,
            updated: updates.length,
            usersBackfilled,
        };
    });
};

const run = async () => {
    const geojsonPath = process.argv[2]
        ? path.resolve(process.cwd(), process.argv[2])
        : DEFAULT_GEOJSON_PATH;

    try {
        if (!fs.existsSync(geojsonPath)) {
            throw new Error(`GeoJSON file not found: ${geojsonPath}`);
        }

        await dbConnect.authenticate();
        const result = await runMigration(geojsonPath);
        console.log("Block -> SubDistrict migration completed:", JSON.stringify(result, null, 2));
        await dbConnect.close();
        process.exit(0);
    } catch (err) {
        console.error("Block -> SubDistrict migration failed:", err.message, err.original?.message || "");
        await dbConnect.close().catch(() => {});
        process.exit(1);
    }
};

run();
