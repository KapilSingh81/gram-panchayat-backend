import fs from "fs";
import path from "path";
import crypto from "crypto";
import readline from "readline";
import { fileURLToPath } from "url";
import { QueryTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_GP_DIR = path.join(__dirname, "..", "LGD_Panchayats_by_state_geojson");
const BATCH_SIZE = 500;

const normalizeName = (name) =>
    String(name || "")
        .trim()
        .toLowerCase()
        .replace(/&/g, "and")
        .replace(/\biv\b/g, "4")
        .replace(/\biii\b/g, "3")
        .replace(/\bii\b/g, "2")
        .replace(/\bi\b/g, "1")
        .replace(/\s+/g, " ");

const compactName = (name) => normalizeName(name).replace(/[^a-z0-9]/g, "");

const phoneticCompact = (name) =>
    compactName(name)
        .replace(/ksh/g, "x")
        .replace(/chh/g, "ch")
        .replace(/sh/g, "s")
        .replace(/ph/g, "f")
        .replace(/bh/g, "b")
        .replace(/dh/g, "d")
        .replace(/th/g, "t")
        .replace(/kh/g, "k")
        .replace(/gh/g, "g")
        .replace(/zh/g, "z")
        .replace(/yee/g, "i")
        .replace(/ee/g, "i")
        .replace(/oo/g, "u")
        .replace(/aa/g, "a")
        .replace(/v/g, "w");

const toTitleCase = (str) =>
    String(str || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ")
        .replace(/(^|[\s(\-/])([a-z])/g, (_, sep, ch) => `${sep}${ch.toUpperCase()}`);

const levenshtein = (a, b) => {
    if (a === b) return 0;
    const m = a.length;
    const n = b.length;
    if (!m) return n;
    if (!n) return m;
    const dp = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
        let prev = dp[0];
        dp[0] = i;
        for (let j = 1; j <= n; j++) {
            const tmp = dp[j];
            dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
            prev = tmp;
        }
    }
    return dp[n];
};

const extractPolygonCoords = (geometry) => {
    if (!geometry || !Array.isArray(geometry.coordinates)) return [];
    if (geometry.type === "Polygon") return [geometry.coordinates];
    if (geometry.type === "MultiPolygon") return geometry.coordinates;
    return [];
};

const resolveGeojsonFiles = (inputPath) => {
    const stat = fs.statSync(inputPath);
    if (stat.isFile()) return [inputPath];
    if (stat.isDirectory()) {
        return fs
            .readdirSync(inputPath)
            .filter((name) => name.endsWith(".geojson"))
            .sort()
            .map((name) => path.join(inputPath, name));
    }
    throw new Error(`Unsupported GeoJSON input path: ${inputPath}`);
};

const streamFeatures = async (filePath, onFeature) => {
    const rl = readline.createInterface({
        input: fs.createReadStream(filePath, { encoding: "utf8" }),
        crlfDelay: Infinity,
    });

    for await (const line of rl) {
        if (!line.startsWith('{"type":"Feature"')) continue;
        const cleaned = line.replace(/,\s*$/, "");
        const feature = JSON.parse(cleaned);
        if (feature && feature.properties) {
            onFeature(feature);
        }
    }
};

const buildBlockResolver = (dbBlockRows) => {
    const addMap = (map, key, val) => {
        if (!key) return;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(val);
    };

    const stateCodeSet = new Set();
    const byStateSubBlockExact = new Map();
    const byStateSubBlockCompact = new Map();
    const byStateSubBlockPhonetic = new Map();
    const byStateSub = new Map();
    const byStateDistBlockExact = new Map();
    const byStateDistBlockCompact = new Map();
    const byStateDistBlockPhonetic = new Map();
    const byStateDist = new Map();
    const byStateBlockCompact = new Map();

    for (const r of dbBlockRows) {
        const sc = String(r.stateCode || "").trim();
        if (!sc) continue;
        stateCodeSet.add(sc);

        const subCode = String(r.subCode || "").trim();
        const bNorm = normalizeName(r.blockName);
        const bComp = compactName(r.blockName);
        const bPhon = phoneticCompact(r.blockName);
        const dComp = compactName(r.distName);

        if (subCode) {
            addMap(byStateSubBlockExact, `${sc}|${subCode}|${bNorm}`, r);
            addMap(byStateSubBlockCompact, `${sc}|${subCode}|${bComp}`, r);
            addMap(byStateSubBlockPhonetic, `${sc}|${subCode}|${bPhon}`, r);
            addMap(byStateSub, `${sc}|${subCode}`, r);
        }
        if (dComp) {
            addMap(byStateDistBlockExact, `${sc}|${dComp}|${bNorm}`, r);
            addMap(byStateDistBlockCompact, `${sc}|${dComp}|${bComp}`, r);
            addMap(byStateDistBlockPhonetic, `${sc}|${dComp}|${bPhon}`, r);
            addMap(byStateDist, `${sc}|${dComp}`, r);
        }
        addMap(byStateBlockCompact, `${sc}|${bComp}`, r);
    }

    const findBestInPool = (pool, bComp, bPhon, maxRatio) => {
        if (!pool || pool.length === 0) return null;
        if (pool.length === 1) return pool[0];

        // Substring / containment check (e.g., Basti <-> Basti Sadar, Budhanpur Seohara <-> Seohara)
        const contained = pool.filter((cand) => {
            const cComp = compactName(cand.blockName);
            return cComp.length >= 4 && bComp.length >= 4 && (cComp.includes(bComp) || bComp.includes(cComp));
        });
        if (contained.length === 1) return contained[0];

        let best = null;
        let bestDist = Infinity;
        let tie = false;
        for (const cand of pool) {
            const dist = levenshtein(bPhon, phoneticCompact(cand.blockName));
            if (dist < bestDist) {
                bestDist = dist;
                best = cand;
                tie = false;
            } else if (dist === bestDist) {
                tie = true;
            }
        }
        if (best && !tie && bestDist <= Math.max(2, Math.floor(bPhon.length * maxRatio))) {
            return best;
        }
        return null;
    };

    const resolveBlock = (props) => {
        const stCode = String(props.st_lgd ?? props.stcode11 ?? "").replace(/^0+/, "");
        if (!stateCodeSet.has(stCode)) return { stateMissing: true, block: null };

        const blkName = String(props.blkname ?? props.block_name ?? props.b_pan_name ?? "").trim();
        if (!blkName) return { stateMissing: false, block: null };

        const sdtCode = String(props.sdt_lgd ?? props.sdtcode11 ?? "").replace(/^0+/, "");
        const bNorm = normalizeName(blkName);
        const bComp = compactName(blkName);
        const bPhon = phoneticCompact(blkName);
        const dComp = compactName(props.dtname || props.d_pan_name || "");

        const exactHits =
            (sdtCode && byStateSubBlockExact.get(`${stCode}|${sdtCode}|${bNorm}`)) ||
            (sdtCode && byStateSubBlockCompact.get(`${stCode}|${sdtCode}|${bComp}`)) ||
            (sdtCode && byStateSubBlockPhonetic.get(`${stCode}|${sdtCode}|${bPhon}`)) ||
            byStateDistBlockExact.get(`${stCode}|${dComp}|${bNorm}`) ||
            byStateDistBlockCompact.get(`${stCode}|${dComp}|${bComp}`) ||
            byStateDistBlockPhonetic.get(`${stCode}|${dComp}|${bPhon}`) ||
            null;
        if (exactHits && exactHits.length > 0) return { stateMissing: false, block: exactHits[0] };

        if (sdtCode) {
            const subPool = byStateSub.get(`${stCode}|${sdtCode}`);
            if (subPool && subPool.length === 1) {
                return { stateMissing: false, block: subPool[0] };
            }
            const subMatch = findBestInPool(subPool, bComp, bPhon, 0.35);
            if (subMatch) return { stateMissing: false, block: subMatch };
        }

        if (dComp) {
            const distMatch = findBestInPool(byStateDist.get(`${stCode}|${dComp}`), bComp, bPhon, 0.25);
            if (distMatch) return { stateMissing: false, block: distMatch };
        }

        const stateWide = byStateBlockCompact.get(`${stCode}|${bComp}`);
        if (stateWide && stateWide.length === 1) {
            return { stateMissing: false, block: stateWide[0] };
        }

        return { stateMissing: false, block: null };
    };

    return resolveBlock;
};

const batchInsertGps = async (rows, transaction) => {
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const chunk = rows.slice(i, i + BATCH_SIZE);
        await dbConnect.query(
            `
            INSERT INTO "gram_panchayat_master"
                ("id", "name", "code", "blockId", "geojson", "status", "is_deleted", "createdAt", "updatedAt")
            SELECT
                c."id",
                c."name",
                c."code",
                c."blockId",
                c."geojson",
                true,
                false,
                NOW(),
                NOW()
            FROM json_to_recordset(:rowsJson) AS c(
                "id" uuid,
                "name" varchar(255),
                "code" varchar(50),
                "blockId" uuid,
                "geojson" jsonb
            );
            `,
            {
                replacements: { rowsJson: JSON.stringify(chunk) },
                transaction,
            }
        );
    }
};

const batchUpdateGps = async (rows, transaction) => {
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const chunk = rows.slice(i, i + BATCH_SIZE);
        await dbConnect.query(
            `
            UPDATE "gram_panchayat_master" AS gp
            SET "code" = COALESCE(c."code", gp."code"),
                "geojson" = COALESCE(c."geojson", gp."geojson"),
                "updatedAt" = NOW()
            FROM json_to_recordset(:rowsJson) AS c(
                "id" uuid,
                "code" varchar(50),
                "geojson" jsonb
            )
            WHERE gp."id" = c."id";
            `,
            {
                replacements: { rowsJson: JSON.stringify(chunk) },
                transaction,
            }
        );
    }
};

/**
 * Ensures `code` and `geojson` exist on `gram_panchayat_master` and imports/updates
 * Gram Panchayats from LGD GeoJSON files scoped by `blockId`.
 */
const importGramPanchayats = async (inputPath) => {
    const files = resolveGeojsonFiles(inputPath);
    if (files.length === 0) {
        throw new Error(`No .geojson files found in ${inputPath}`);
    }

    return dbConnect.transaction(async (transaction) => {
        await dbConnect.query(
            `
            ALTER TABLE "gram_panchayat_master"
                ADD COLUMN IF NOT EXISTS "code" VARCHAR(50),
                ADD COLUMN IF NOT EXISTS "geojson" JSONB;
            CREATE INDEX IF NOT EXISTS "idx_gp_block" ON "gram_panchayat_master" ("blockId");
            CREATE INDEX IF NOT EXISTS "idx_gp_code" ON "gram_panchayat_master" ("code");
            `,
            { transaction }
        );

        const dbBlocks = await dbConnect.query(
            `
            SELECT b."id" AS "blockId", b."name" AS "blockName",
                   sd."sub_district_code" AS "subCode",
                   d."name" AS "distName",
                   s."state_code" AS "stateCode"
            FROM "block_master" b
            JOIN "sub_district_master" sd ON sd."id" = b."subDistrictId"
            JOIN "district_master" d ON d."id" = sd."districtId"
            JOIN "state_master" s ON s."id" = d."stateId";
            `,
            { type: QueryTypes.SELECT, transaction }
        );

        const existingGps = await dbConnect.query(
            `SELECT "id", "name", "code", "blockId" FROM "gram_panchayat_master";`,
            { type: QueryTypes.SELECT, transaction }
        );

        const existingByBlockCode = new Map();
        const existingByBlockName = new Map();
        for (const gp of existingGps) {
            if (gp.code) existingByBlockCode.set(`${gp.blockId}||${String(gp.code).trim()}`, gp);
            existingByBlockName.set(`${gp.blockId}||${normalizeName(gp.name)}`, gp);
        }

        const resolveBlock = buildBlockResolver(dbBlocks);

        let totalFeaturesRead = 0;
        let skippedNoGp = 0;
        let stateNotFoundCount = 0;
        let blockNotFoundCount = 0;
        let totalInserted = 0;
        let totalUpdated = 0;

        for (const filePath of files) {
            const aggregatedByKey = new Map();

            await streamFeatures(filePath, (feature) => {
                totalFeaturesRead += 1;
                const props = feature.properties;

                const gpCode = String(props.gp_code ?? props.gpcode ?? "").trim();
                const gpName = String(props.gp_name ?? props.gpname ?? "").trim();
                if (!gpName || !gpCode || gpCode === "0" || gpCode.toUpperCase() === "NOT AVAILABLE") {
                    skippedNoGp += 1;
                    return;
                }

                const resolved = resolveBlock(props);
                if (resolved.stateMissing) {
                    stateNotFoundCount += 1;
                    return;
                }
                if (!resolved.block) {
                    blockNotFoundCount += 1;
                    return;
                }

                const blockId = resolved.block.blockId;
                const key = `${blockId}||${gpCode}`;
                const polyCoords = extractPolygonCoords(feature.geometry);

                let entry = aggregatedByKey.get(key);
                if (!entry) {
                    entry = {
                        blockId,
                        code: gpCode,
                        name: toTitleCase(gpName),
                        coords: [],
                    };
                    aggregatedByKey.set(key, entry);
                }
                for (const poly of polyCoords) {
                    entry.coords.push(poly);
                }
            });

            const inserts = [];
            const updatesById = new Map();

            for (const entry of aggregatedByKey.values()) {
                const geojson = entry.coords.length > 0
                    ? { type: "MultiPolygon", coordinates: entry.coords }
                    : null;

                const existing =
                    existingByBlockCode.get(`${entry.blockId}||${entry.code}`) ||
                    existingByBlockName.get(`${entry.blockId}||${normalizeName(entry.name)}`) ||
                    null;

                if (existing) {
                    updatesById.set(existing.id, {
                        id: existing.id,
                        code: entry.code,
                        geojson,
                    });
                    existingByBlockCode.set(`${entry.blockId}||${entry.code}`, {
                        ...existing,
                        code: entry.code,
                    });
                } else {
                    const id = crypto.randomUUID();
                    const row = {
                        id,
                        name: entry.name,
                        code: entry.code,
                        blockId: entry.blockId,
                        geojson,
                    };
                    inserts.push(row);
                    const meta = { id, name: entry.name, code: entry.code, blockId: entry.blockId };
                    existingByBlockCode.set(`${entry.blockId}||${entry.code}`, meta);
                    existingByBlockName.set(`${entry.blockId}||${normalizeName(entry.name)}`, meta);
                }
            }

            if (inserts.length > 0) {
                await batchInsertGps(inserts, transaction);
                totalInserted += inserts.length;
            }
            const updates = [...updatesById.values()];
            if (updates.length > 0) {
                await batchUpdateGps(updates, transaction);
                totalUpdated += updates.length;
            }
        }

        const [{ totalDbGps, withCode, withGeojson }] = await dbConnect.query(
            `
            SELECT COUNT(*)::int AS "totalDbGps",
                   COUNT(*) FILTER (WHERE "code" IS NOT NULL)::int AS "withCode",
                   COUNT(*) FILTER (WHERE "geojson" IS NOT NULL)::int AS "withGeojson"
            FROM "gram_panchayat_master";
            `,
            { type: QueryTypes.SELECT, transaction }
        );

        return {
            inputPath,
            totalFilesProcessed: files.length,
            totalFeaturesRead,
            skippedNoGp,
            stateNotFoundCount,
            blockNotFoundCount,
            inserted: totalInserted,
            updated: totalUpdated,
            totalDbGps,
            withCode,
            withGeojson,
        };
    });
};

const run = async () => {
    const inputPath = process.argv[2]
        ? path.resolve(process.cwd(), process.argv[2])
        : DEFAULT_GP_DIR;

    try {
        if (!fs.existsSync(inputPath)) {
            throw new Error(`GeoJSON path not found: ${inputPath}`);
        }

        await dbConnect.authenticate();
        const result = await importGramPanchayats(inputPath);
        console.log("Gram Panchayat import completed:", JSON.stringify(result, null, 2));
        await dbConnect.close();
        process.exit(0);
    } catch (err) {
        console.error("Gram Panchayat import failed:", err.message, err.original?.message || "");
        await dbConnect.close().catch(() => {});
        process.exit(1);
    }
};

run();
