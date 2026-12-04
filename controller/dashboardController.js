import { QueryTypes, Op } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import userModel from "../model/userModel.js";
import { roleModel } from "../model/roleModel.js";
import stateModel from "../model/stateModel.js";
import districtModel from "../model/districtModel.js";
import subDistrictModel from "../model/subDistrictModel.js";
import blockModel from "../model/blockModel.js";
import gramPanchayatModel from "../model/gramPanchayatModel.js";
import villageMasterModel from "../model/villageMasterModel.js";
import ResponseService from "../utils/httpService.js";
import { maskUserSensitiveFields } from "../utils/helper.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAP_LEVELS = ["state", "district", "subdistrict", "block", "village", "all"];
const FILTER_KEYS = ["countryId", "stateId", "districtId", "subDistrictId", "blockId", "gramPanchayatId", "villageId"];

const parseFilters = (query) => {
    const filters = {};
    for (const key of FILTER_KEYS) {
        const raw = query[key];
        if (raw === undefined || raw === "") {
            filters[key] = null;
            continue;
        }
        const value = String(raw).trim();
        if (!UUID_REGEX.test(value)) {
            return { error: `Invalid ${key}` };
        }
        filters[key] = value;
    }
    return { filters };
};

const toNum = (v) => Number(v || 0);

const toFeatureCollection = (rows, level) => ({
    type: "FeatureCollection",
    features: rows
        .filter((r) => r.geojson)
        .map(({ geojson, ...props }) => ({
            type: "Feature",
            id: props.id,
            properties: { ...props, level },
            geometry: geojson,
        })),
});

const buildUserScopeSql = (filters) => {
    if (filters.villageId) {
        return `AND (u."villageId" = :villageId OR :villageId::uuid = ANY(u."villageIds"))`;
    }
    if (filters.gramPanchayatId) return `AND u."gramPanchayatId" = :gramPanchayatId`;
    if (filters.blockId) return `AND u."blockId" = :blockId`;
    if (filters.subDistrictId) return `AND u."subDistrictId" = :subDistrictId`;
    if (filters.districtId) return `AND u."districtId" = :districtId`;
    if (filters.stateId) return `AND COALESCE(u."stateId", ud."stateId") = :stateId`;
    if (filters.countryId) return `AND (us."countryId" = :countryId OR u."stateId" IS NULL)`;
    return "";
};

const buildVillageScopeSql = (filters) => {
    const parts = [];
    if (filters.countryId) parts.push(`AND s."countryId" = :countryId`);
    if (filters.stateId) parts.push(`AND d."stateId" = :stateId`);
    if (filters.districtId) parts.push(`AND sd."districtId" = :districtId`);
    if (filters.subDistrictId) parts.push(`AND b."subDistrictId" = :subDistrictId`);
    if (filters.blockId) parts.push(`AND b."id" = :blockId`);
    if (filters.gramPanchayatId) parts.push(`AND v."gramPanchayatId" = :gramPanchayatId`);
    if (filters.villageId) parts.push(`AND v."id" = :villageId`);
    return parts.join(" ");
};

const VILLAGE_JOINS = `
    FROM village_master v
    LEFT JOIN gram_panchayat_master gp ON gp."id" = v."gramPanchayatId" AND gp."is_deleted" = false
    JOIN block_master b ON b."id" = COALESCE(v."blockId", gp."blockId") AND b."is_deleted" = false
    JOIN sub_district_master sd ON sd."id" = b."subDistrictId" AND sd."is_deleted" = false
    JOIN district_master d ON d."id" = sd."districtId" AND d."is_deleted" = false
    JOIN state_master s ON s."id" = d."stateId" AND s."is_deleted" = false
    WHERE v."is_deleted" = false
`;

// Pre-aggregated village counts/population per block avoid row multiplication across GPs.
const BLOCK_VILLAGE_SUBQUERY = `
    SELECT COALESCE(v."blockId", gp."blockId") AS "blockId",
           COUNT(*)::int AS "villageCount",
           COALESCE(SUM(v."malePopulation" + v."femalePopulation"), 0)::bigint AS "totalPopulation"
    FROM village_master v
    LEFT JOIN gram_panchayat_master gp ON gp."id" = v."gramPanchayatId" AND gp."is_deleted" = false
    WHERE v."is_deleted" = false
    GROUP BY 1
`;

const BLOCK_GP_SUBQUERY = `
    SELECT "blockId", COUNT(*)::int AS "gramPanchayatCount"
    FROM gram_panchayat_master
    WHERE "is_deleted" = false
    GROUP BY "blockId"
`;

const resolveActiveLevel = (filters) => {
    if (filters.villageId || filters.blockId || filters.gramPanchayatId) return "village";
    if (filters.subDistrictId) return "block";
    if (filters.districtId) return "subdistrict";
    if (filters.stateId) return "district";
    return "state";
};

const aggregateJsonTags = (rows, field, limit = 10) => {
    const counts = new Map();
    for (const row of rows) {
        let items = [];
        try {
            const parsed = typeof row[field] === "string" ? JSON.parse(row[field]) : row[field];
            if (Array.isArray(parsed)) items = parsed;
        } catch {
            items = [];
        }
        for (const item of items) {
            const label = String(item || "").trim();
            if (!label) continue;
            counts.set(label, (counts.get(label) || 0) + 1);
        }
    }
    return [...counts.entries()]
        .map(([name, villageCount]) => ({ name, villageCount }))
        .sort((a, b) => b.villageCount - a.villageCount || a.name.localeCompare(b.name))
        .slice(0, limit);
};

const fetchBreadcrumb = async (filters) => {
    const [state, district, subDistrict, block, gramPanchayat, village] = await Promise.all([
        filters.stateId
            ? stateModel.findOne({ where: { id: filters.stateId, is_deleted: false }, attributes: ["id", "stateName", "state_code", "countryId"] })
            : null,
        filters.districtId
            ? districtModel.findOne({ where: { id: filters.districtId, is_deleted: false }, attributes: ["id", "name", "district_code", "stateId"] })
            : null,
        filters.subDistrictId
            ? subDistrictModel.findOne({ where: { id: filters.subDistrictId, is_deleted: false }, attributes: ["id", "name", "sub_district_code", "districtId"] })
            : null,
        filters.blockId
            ? blockModel.findOne({ where: { id: filters.blockId, is_deleted: false }, attributes: ["id", "name", "block_code", "subDistrictId"] })
            : null,
        filters.gramPanchayatId
            ? gramPanchayatModel.findOne({ where: { id: filters.gramPanchayatId, is_deleted: false }, attributes: ["id", "name", "code", "blockId"] })
            : null,
        filters.villageId
            ? villageMasterModel.findOne({ where: { id: filters.villageId, is_deleted: false }, attributes: ["id", "name", "village_code", "blockId", "gramPanchayatId"] })
            : null,
    ]);
    return { state, district, subDistrict, block, gramPanchayat, village };
};

const fetchMapLayer = async (level, filters, limit = null) => {
    const safeLimit = limit ? `LIMIT ${Number(limit)}` : "";

    if (level === "state") {
        const conds = [`s."is_deleted" = false`];
        if (filters.countryId) conds.push(`s."countryId" = :countryId`);
        if (filters.stateId) conds.push(`s."id" = :stateId`);

        const rows = await dbConnect.query(
            `SELECT s."id", s."stateName" AS "name", s."state_code" AS "code", s."state_code", s."countryId", s."geojson",
                    COUNT(DISTINCT d."id")::int AS "districtCount",
                    COUNT(DISTINCT sd."id")::int AS "subDistrictCount",
                    COUNT(DISTINCT b."id")::int AS "blockCount",
                    COALESCE(SUM(bv."villageCount"), 0)::int AS "villageCount",
                    COALESCE(SUM(bv."totalPopulation"), 0)::bigint AS "totalPopulation"
             FROM state_master s
             LEFT JOIN district_master d ON d."stateId" = s."id" AND d."is_deleted" = false
             LEFT JOIN sub_district_master sd ON sd."districtId" = d."id" AND sd."is_deleted" = false
             LEFT JOIN block_master b ON b."subDistrictId" = sd."id" AND b."is_deleted" = false
             LEFT JOIN (${BLOCK_VILLAGE_SUBQUERY}) bv ON bv."blockId" = b."id"
             WHERE ${conds.join(" AND ")}
             GROUP BY s."id"
             ORDER BY s."stateName" ASC
             ${safeLimit}`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return toFeatureCollection(
            rows.map((r) => ({ ...r, totalPopulation: toNum(r.totalPopulation) })),
            "state"
        );
    }

    if (level === "district") {
        const conds = [`d."is_deleted" = false`, `s."is_deleted" = false`];
        if (filters.countryId) conds.push(`s."countryId" = :countryId`);
        if (filters.stateId) conds.push(`d."stateId" = :stateId`);
        if (filters.districtId) conds.push(`d."id" = :districtId`);

        const rows = await dbConnect.query(
            `SELECT d."id", d."name", d."district_code" AS "code", d."district_code", d."stateId", s."stateName", d."geojson",
                    COUNT(DISTINCT sd."id")::int AS "subDistrictCount",
                    COUNT(DISTINCT b."id")::int AS "blockCount",
                    COALESCE(SUM(bv."villageCount"), 0)::int AS "villageCount",
                    COALESCE(SUM(bv."totalPopulation"), 0)::bigint AS "totalPopulation"
             FROM district_master d
             JOIN state_master s ON s."id" = d."stateId"
             LEFT JOIN sub_district_master sd ON sd."districtId" = d."id" AND sd."is_deleted" = false
             LEFT JOIN block_master b ON b."subDistrictId" = sd."id" AND b."is_deleted" = false
             LEFT JOIN (${BLOCK_VILLAGE_SUBQUERY}) bv ON bv."blockId" = b."id"
             WHERE ${conds.join(" AND ")}
             GROUP BY d."id", s."stateName"
             ORDER BY d."name" ASC
             ${safeLimit}`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return toFeatureCollection(
            rows.map((r) => ({ ...r, totalPopulation: toNum(r.totalPopulation) })),
            "district"
        );
    }

    if (level === "subdistrict") {
        const conds = [`sd."is_deleted" = false`, `d."is_deleted" = false`, `s."is_deleted" = false`];
        if (filters.countryId) conds.push(`s."countryId" = :countryId`);
        if (filters.stateId) conds.push(`d."stateId" = :stateId`);
        if (filters.districtId) conds.push(`sd."districtId" = :districtId`);
        if (filters.subDistrictId) conds.push(`sd."id" = :subDistrictId`);

        const rows = await dbConnect.query(
            `SELECT sd."id", sd."name", sd."sub_district_code" AS "code", sd."sub_district_code", sd."districtId", d."name" AS "districtName", d."stateId", sd."geojson",
                    COUNT(DISTINCT b."id")::int AS "blockCount",
                    COALESCE(SUM(bv."villageCount"), 0)::int AS "villageCount",
                    COALESCE(SUM(bv."totalPopulation"), 0)::bigint AS "totalPopulation"
             FROM sub_district_master sd
             JOIN district_master d ON d."id" = sd."districtId"
             JOIN state_master s ON s."id" = d."stateId"
             LEFT JOIN block_master b ON b."subDistrictId" = sd."id" AND b."is_deleted" = false
             LEFT JOIN (${BLOCK_VILLAGE_SUBQUERY}) bv ON bv."blockId" = b."id"
             WHERE ${conds.join(" AND ")}
             GROUP BY sd."id", d."name", d."stateId"
             ORDER BY sd."name" ASC
             ${safeLimit}`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return toFeatureCollection(
            rows.map((r) => ({ ...r, totalPopulation: toNum(r.totalPopulation) })),
            "subdistrict"
        );
    }

    if (level === "block") {
        const conds = [
            `b."is_deleted" = false`,
            `sd."is_deleted" = false`,
            `d."is_deleted" = false`,
            `s."is_deleted" = false`,
        ];
        if (filters.countryId) conds.push(`s."countryId" = :countryId`);
        if (filters.stateId) conds.push(`d."stateId" = :stateId`);
        if (filters.districtId) conds.push(`sd."districtId" = :districtId`);
        if (filters.subDistrictId) conds.push(`b."subDistrictId" = :subDistrictId`);
        if (filters.blockId) conds.push(`b."id" = :blockId`);

        const rows = await dbConnect.query(
            `SELECT b."id", b."name", b."block_code" AS "code", b."block_code", b."subDistrictId", sd."name" AS "subDistrictName",
                    sd."districtId", d."name" AS "districtName", d."stateId", b."geojson",
                    COALESCE(bg."gramPanchayatCount", 0)::int AS "gramPanchayatCount",
                    COALESCE(bv."villageCount", 0)::int AS "villageCount",
                    COALESCE(bv."totalPopulation", 0)::bigint AS "totalPopulation"
             FROM block_master b
             JOIN sub_district_master sd ON sd."id" = b."subDistrictId"
             JOIN district_master d ON d."id" = sd."districtId"
             JOIN state_master s ON s."id" = d."stateId"
             LEFT JOIN (${BLOCK_GP_SUBQUERY}) bg ON bg."blockId" = b."id"
             LEFT JOIN (${BLOCK_VILLAGE_SUBQUERY}) bv ON bv."blockId" = b."id"
             WHERE ${conds.join(" AND ")}
             ORDER BY b."name" ASC
             ${safeLimit}`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return toFeatureCollection(
            rows.map((r) => ({ ...r, totalPopulation: toNum(r.totalPopulation) })),
            "block"
        );
    }

    const villageWhere = buildVillageScopeSql(filters);
    const rows = await dbConnect.query(
        `SELECT v."id", v."name", v."village_code" AS "code", v."village_code",
                COALESCE(v."blockId", gp."blockId") AS "blockId",
                v."gramPanchayatId",
                gp."name" AS "gramPanchayatName",
                gp."code" AS "gramPanchayatCode",
                b."name" AS "blockName",
                b."subDistrictId",
                sd."name" AS "subDistrictName",
                sd."districtId",
                d."name" AS "districtName",
                d."stateId",
                s."stateName",
                v."malePopulation",
                v."femalePopulation",
                (v."malePopulation" + v."femalePopulation")::int AS "totalPopulation",
                v."area",
                v."totalHospital",
                v."totalSchool",
                v."totalRoads",
                v."totalShops",
                v."geojson"
         ${VILLAGE_JOINS}
         ${villageWhere}
         ORDER BY v."name" ASC
         ${safeLimit}`,
        { replacements: filters, type: QueryTypes.SELECT }
    );
    return toFeatureCollection(rows, "village");
};

const fetchSelectedBoundary = async (filters) => {
    if (filters.villageId) {
        const [row] = await dbConnect.query(
            `SELECT "id", "name", "village_code" AS "code", "village_code", "geojson" FROM village_master WHERE "id" = :villageId AND "is_deleted" = false`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return row?.geojson
            ? { type: "Feature", id: row.id, properties: { id: row.id, name: row.name, code: row.code, village_code: row.village_code, level: "village" }, geometry: row.geojson }
            : null;
    }
    if (filters.blockId) {
        const [row] = await dbConnect.query(
            `SELECT "id", "name", "block_code" AS "code", "block_code", "geojson" FROM block_master WHERE "id" = :blockId AND "is_deleted" = false`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return row?.geojson
            ? { type: "Feature", id: row.id, properties: { id: row.id, name: row.name, code: row.code, block_code: row.block_code, level: "block" }, geometry: row.geojson }
            : null;
    }
    if (filters.subDistrictId) {
        const [row] = await dbConnect.query(
            `SELECT "id", "name", "sub_district_code" AS "code", "sub_district_code", "geojson" FROM sub_district_master WHERE "id" = :subDistrictId AND "is_deleted" = false`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return row?.geojson
            ? { type: "Feature", id: row.id, properties: { id: row.id, name: row.name, code: row.code, sub_district_code: row.sub_district_code, level: "subdistrict" }, geometry: row.geojson }
            : null;
    }
    if (filters.districtId) {
        const [row] = await dbConnect.query(
            `SELECT "id", "name", "district_code" AS "code", "district_code", "geojson" FROM district_master WHERE "id" = :districtId AND "is_deleted" = false`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return row?.geojson
            ? { type: "Feature", id: row.id, properties: { id: row.id, name: row.name, code: row.code, district_code: row.district_code, level: "district" }, geometry: row.geojson }
            : null;
    }
    if (filters.stateId) {
        const [row] = await dbConnect.query(
            `SELECT "id", "stateName" AS "name", "state_code" AS "code", "state_code", "geojson" FROM state_master WHERE "id" = :stateId AND "is_deleted" = false`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return row?.geojson
            ? { type: "Feature", id: row.id, properties: { id: row.id, name: row.name, code: row.code, state_code: row.state_code, level: "state" }, geometry: row.geojson }
            : null;
    }
    return null;
};

const fetchChildBreakdown = async (activeLevel, filters) => {
    if (activeLevel === "state") {
        const conds = [`s."is_deleted" = false`];
        if (filters.countryId) conds.push(`s."countryId" = :countryId`);
        const rows = await dbConnect.query(
            `SELECT s."id", s."stateName" AS "name", s."state_code" AS "code", s."state_code",
                    COUNT(DISTINCT d."id")::int AS "districtCount",
                    COUNT(DISTINCT sd."id")::int AS "subDistrictCount",
                    COUNT(DISTINCT b."id")::int AS "blockCount",
                    COALESCE(SUM(bv."villageCount"), 0)::int AS "villageCount",
                    COALESCE(SUM(bv."totalPopulation"), 0)::bigint AS "totalPopulation",
                    (s."geojson" IS NOT NULL) AS "hasGeojson"
             FROM state_master s
             LEFT JOIN district_master d ON d."stateId" = s."id" AND d."is_deleted" = false
             LEFT JOIN sub_district_master sd ON sd."districtId" = d."id" AND sd."is_deleted" = false
             LEFT JOIN block_master b ON b."subDistrictId" = sd."id" AND b."is_deleted" = false
             LEFT JOIN (${BLOCK_VILLAGE_SUBQUERY}) bv ON bv."blockId" = b."id"
             WHERE ${conds.join(" AND ")}
             GROUP BY s."id"
             ORDER BY s."stateName" ASC`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return rows.map((r) => ({ ...r, totalPopulation: toNum(r.totalPopulation) }));
    }

    if (activeLevel === "district") {
        const rows = await dbConnect.query(
            `SELECT d."id", d."name", d."district_code" AS "code", d."district_code",
                    COUNT(DISTINCT sd."id")::int AS "subDistrictCount",
                    COUNT(DISTINCT b."id")::int AS "blockCount",
                    COALESCE(SUM(bv."villageCount"), 0)::int AS "villageCount",
                    COALESCE(SUM(bv."totalPopulation"), 0)::bigint AS "totalPopulation",
                    (d."geojson" IS NOT NULL) AS "hasGeojson"
             FROM district_master d
             LEFT JOIN sub_district_master sd ON sd."districtId" = d."id" AND sd."is_deleted" = false
             LEFT JOIN block_master b ON b."subDistrictId" = sd."id" AND b."is_deleted" = false
             LEFT JOIN (${BLOCK_VILLAGE_SUBQUERY}) bv ON bv."blockId" = b."id"
             WHERE d."is_deleted" = false AND d."stateId" = :stateId
             GROUP BY d."id"
             ORDER BY d."name" ASC`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return rows.map((r) => ({ ...r, totalPopulation: toNum(r.totalPopulation) }));
    }

    if (activeLevel === "subdistrict") {
        const rows = await dbConnect.query(
            `SELECT sd."id", sd."name", sd."sub_district_code" AS "code", sd."sub_district_code",
                    COUNT(DISTINCT b."id")::int AS "blockCount",
                    COALESCE(SUM(bv."villageCount"), 0)::int AS "villageCount",
                    COALESCE(SUM(bv."totalPopulation"), 0)::bigint AS "totalPopulation",
                    (sd."geojson" IS NOT NULL) AS "hasGeojson"
             FROM sub_district_master sd
             LEFT JOIN block_master b ON b."subDistrictId" = sd."id" AND b."is_deleted" = false
             LEFT JOIN (${BLOCK_VILLAGE_SUBQUERY}) bv ON bv."blockId" = b."id"
             WHERE sd."is_deleted" = false AND sd."districtId" = :districtId
             GROUP BY sd."id"
             ORDER BY sd."name" ASC`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return rows.map((r) => ({ ...r, totalPopulation: toNum(r.totalPopulation) }));
    }

    if (activeLevel === "block") {
        const rows = await dbConnect.query(
            `SELECT b."id", b."name", b."block_code" AS "code", b."block_code",
                    COALESCE(bg."gramPanchayatCount", 0)::int AS "gramPanchayatCount",
                    COALESCE(bv."villageCount", 0)::int AS "villageCount",
                    COALESCE(bv."totalPopulation", 0)::bigint AS "totalPopulation",
                    (b."geojson" IS NOT NULL) AS "hasGeojson"
             FROM block_master b
             LEFT JOIN (${BLOCK_GP_SUBQUERY}) bg ON bg."blockId" = b."id"
             LEFT JOIN (${BLOCK_VILLAGE_SUBQUERY}) bv ON bv."blockId" = b."id"
             WHERE b."is_deleted" = false AND b."subDistrictId" = :subDistrictId
             ORDER BY b."name" ASC`,
            { replacements: filters, type: QueryTypes.SELECT }
        );
        return rows.map((r) => ({ ...r, totalPopulation: toNum(r.totalPopulation) }));
    }

    const villageWhere = buildVillageScopeSql(filters);
    const rows = await dbConnect.query(
        `SELECT v."id", v."name", v."village_code" AS "code", v."village_code",
                COALESCE(v."blockId", gp."blockId") AS "blockId",
                v."gramPanchayatId",
                gp."name" AS "gramPanchayatName",
                gp."code" AS "gramPanchayatCode",
                v."malePopulation", v."femalePopulation",
                (v."malePopulation" + v."femalePopulation")::int AS "totalPopulation",
                v."area", v."totalHospital", v."totalSchool", v."totalRoads", v."totalShops",
                (v."geojson" IS NOT NULL) AS "hasGeojson"
         ${VILLAGE_JOINS}
         ${villageWhere}
         ORDER BY v."name" ASC
         LIMIT 500`,
        { replacements: filters, type: QueryTypes.SELECT }
    );
    return rows;
};

export const getDashboardOverview = async (req, res) => {
    try {
        const parsed = parseFilters(req.query);
        if (parsed.error) return ResponseService.badRequest(res, parsed.error);
        const { filters } = parsed;

        const includeMap = req.query.includeMap !== "false";
        const activeLevel = resolveActiveLevel(filters);

        const stateConds = [`s."is_deleted" = false`];
        if (filters.countryId) stateConds.push(`s."countryId" = :countryId`);
        if (filters.stateId) stateConds.push(`s."id" = :stateId`);

        const distConds = [`d."is_deleted" = false`, `s."is_deleted" = false`];
        if (filters.countryId) distConds.push(`s."countryId" = :countryId`);
        if (filters.stateId) distConds.push(`d."stateId" = :stateId`);
        if (filters.districtId) distConds.push(`d."id" = :districtId`);

        const subDistrictConds = [`sd."is_deleted" = false`, `d."is_deleted" = false`, `s."is_deleted" = false`];
        if (filters.countryId) subDistrictConds.push(`s."countryId" = :countryId`);
        if (filters.stateId) subDistrictConds.push(`d."stateId" = :stateId`);
        if (filters.districtId) subDistrictConds.push(`sd."districtId" = :districtId`);
        if (filters.subDistrictId) subDistrictConds.push(`sd."id" = :subDistrictId`);

        const blockConds = [`b."is_deleted" = false`, `sd."is_deleted" = false`, `d."is_deleted" = false`, `s."is_deleted" = false`];
        if (filters.countryId) blockConds.push(`s."countryId" = :countryId`);
        if (filters.stateId) blockConds.push(`d."stateId" = :stateId`);
        if (filters.districtId) blockConds.push(`sd."districtId" = :districtId`);
        if (filters.subDistrictId) blockConds.push(`b."subDistrictId" = :subDistrictId`);
        if (filters.blockId) blockConds.push(`b."id" = :blockId`);

        const gpConds = [
            `gp."is_deleted" = false`,
            `b."is_deleted" = false`,
            `sd."is_deleted" = false`,
            `d."is_deleted" = false`,
            `s."is_deleted" = false`,
        ];
        if (filters.countryId) gpConds.push(`s."countryId" = :countryId`);
        if (filters.stateId) gpConds.push(`d."stateId" = :stateId`);
        if (filters.districtId) gpConds.push(`sd."districtId" = :districtId`);
        if (filters.subDistrictId) gpConds.push(`b."subDistrictId" = :subDistrictId`);
        if (filters.blockId) gpConds.push(`gp."blockId" = :blockId`);
        if (filters.gramPanchayatId) gpConds.push(`gp."id" = :gramPanchayatId`);

        const villageWhere = buildVillageScopeSql(filters);
        const userWhere = buildUserScopeSql(filters);

        const recentWhere = { is_deleted: false };
        for (const key of ["stateId", "districtId", "subDistrictId", "blockId", "gramPanchayatId"]) {
            if (filters[key]) recentWhere[key] = filters[key];
        }
        if (filters.villageId) {
            recentWhere[Op.or] = [
                { villageId: filters.villageId },
                { villageIds: { [Op.contains]: [filters.villageId] } },
            ];
        }

        const [
            breadcrumb,
            [countryRow],
            [stateRow],
            [districtRow],
            [subDistrictRow],
            [blockRow],
            [gpRow],
            [villageAgg],
            tagRows,
            [userAgg],
            categoryRows,
            recentUsersRaw,
            breakdown,
            mapFeatures,
            selectedBoundary,
        ] = await Promise.all([
            fetchBreadcrumb(filters),
            dbConnect.query(`SELECT COUNT(*)::int AS "total" FROM country_master WHERE "is_deleted" = false`, { type: QueryTypes.SELECT }),
            dbConnect.query(
                `SELECT COUNT(*)::int AS "total", COUNT(*) FILTER (WHERE s."geojson" IS NOT NULL)::int AS "withGeojson"
                 FROM state_master s WHERE ${stateConds.join(" AND ")}`,
                { replacements: filters, type: QueryTypes.SELECT }
            ),
            dbConnect.query(
                `SELECT COUNT(*)::int AS "total", COUNT(*) FILTER (WHERE d."geojson" IS NOT NULL)::int AS "withGeojson"
                 FROM district_master d JOIN state_master s ON s."id" = d."stateId"
                 WHERE ${distConds.join(" AND ")}`,
                { replacements: filters, type: QueryTypes.SELECT }
            ),
            dbConnect.query(
                `SELECT COUNT(*)::int AS "total", COUNT(*) FILTER (WHERE sd."geojson" IS NOT NULL)::int AS "withGeojson"
                 FROM sub_district_master sd
                 JOIN district_master d ON d."id" = sd."districtId"
                 JOIN state_master s ON s."id" = d."stateId"
                 WHERE ${subDistrictConds.join(" AND ")}`,
                { replacements: filters, type: QueryTypes.SELECT }
            ),
            dbConnect.query(
                `SELECT COUNT(*)::int AS "total", COUNT(*) FILTER (WHERE b."geojson" IS NOT NULL)::int AS "withGeojson"
                 FROM block_master b
                 JOIN sub_district_master sd ON sd."id" = b."subDistrictId"
                 JOIN district_master d ON d."id" = sd."districtId"
                 JOIN state_master s ON s."id" = d."stateId"
                 WHERE ${blockConds.join(" AND ")}`,
                { replacements: filters, type: QueryTypes.SELECT }
            ),
            dbConnect.query(
                `SELECT COUNT(*)::int AS "total"
                 FROM gram_panchayat_master gp
                 JOIN block_master b ON b."id" = gp."blockId"
                 JOIN sub_district_master sd ON sd."id" = b."subDistrictId"
                 JOIN district_master d ON d."id" = sd."districtId"
                 JOIN state_master s ON s."id" = d."stateId"
                 WHERE ${gpConds.join(" AND ")}`,
                { replacements: filters, type: QueryTypes.SELECT }
            ),
            dbConnect.query(
                `SELECT COUNT(*)::int AS "total",
                        COUNT(*) FILTER (WHERE v."geojson" IS NOT NULL)::int AS "withGeojson",
                        COALESCE(SUM(v."malePopulation"), 0)::bigint AS "totalMalePopulation",
                        COALESCE(SUM(v."femalePopulation"), 0)::bigint AS "totalFemalePopulation",
                        COALESCE(SUM(v."area"), 0)::double precision AS "totalArea",
                        COALESCE(SUM(v."totalHospital"), 0)::bigint AS "totalHospital",
                        COALESCE(SUM(v."totalSchool"), 0)::bigint AS "totalSchool",
                        COALESCE(SUM(v."primarySchool"), 0)::bigint AS "primarySchool",
                        COALESCE(SUM(v."secondarySchool"), 0)::bigint AS "secondarySchool",
                        COALESCE(SUM(v."totalRoads"), 0)::bigint AS "totalRoads",
                        COALESCE(SUM(v."totalShops"), 0)::bigint AS "totalShops"
                 ${VILLAGE_JOINS}
                 ${villageWhere}`,
                { replacements: filters, type: QueryTypes.SELECT }
            ),
            dbConnect.query(
                `SELECT v."crops", v."diseases"
                 ${VILLAGE_JOINS}
                 ${villageWhere}
                 AND (v."crops" <> '[]' OR v."diseases" <> '[]')`,
                { replacements: filters, type: QueryTypes.SELECT }
            ),
            dbConnect.query(
                `SELECT COUNT(*)::int AS "total",
                        COUNT(*) FILTER (WHERE u."status" = true)::int AS "active",
                        COUNT(*) FILTER (WHERE u."status" = false)::int AS "inactive",
                        COUNT(*) FILTER (WHERE LOWER(r."name") = 'admin')::int AS "admins",
                        COUNT(*) FILTER (WHERE LOWER(r."name") = 'spoc')::int AS "spocs",
                        COUNT(*) FILTER (WHERE LOWER(r."name") = 'stakeholder')::int AS "stakeholders",
                        COUNT(*) FILTER (WHERE LOWER(r."name") = 'villager')::int AS "villagers",
                        COUNT(*) FILTER (WHERE LOWER(r."name") = 'spoc' AND u."spocType" = 'SINGLE')::int AS "spocSingle",
                        COUNT(*) FILTER (WHERE LOWER(r."name") = 'spoc' AND u."spocType" = 'MULTIPLE')::int AS "spocMultiple",
                        COUNT(*) FILTER (WHERE LOWER(r."name") = 'villager' AND u."gender" = 'MALE')::int AS "maleVillagers",
                        COUNT(*) FILTER (WHERE LOWER(r."name") = 'villager' AND u."gender" = 'FEMALE')::int AS "femaleVillagers",
                        COUNT(*) FILTER (WHERE LOWER(r."name") = 'villager' AND u."gender" = 'OTHER')::int AS "otherVillagers"
                 FROM user_master u
                 JOIN role_master r ON r."id" = u."roleId" AND r."is_deleted" = false
                 LEFT JOIN district_master ud ON ud."id" = u."districtId"
                 LEFT JOIN state_master us ON us."id" = COALESCE(u."stateId", ud."stateId")
                 WHERE u."is_deleted" = false ${userWhere}`,
                { replacements: filters, type: QueryTypes.SELECT }
            ),
            dbConnect.query(
                `SELECT COALESCE(NULLIF(TRIM(u."category"), ''), 'Unspecified') AS "category", COUNT(*)::int AS "count"
                 FROM user_master u
                 JOIN role_master r ON r."id" = u."roleId" AND r."is_deleted" = false
                 LEFT JOIN district_master ud ON ud."id" = u."districtId"
                 LEFT JOIN state_master us ON us."id" = COALESCE(u."stateId", ud."stateId")
                 WHERE u."is_deleted" = false AND LOWER(r."name") = 'villager' ${userWhere}
                 GROUP BY 1
                 ORDER BY "count" DESC
                 LIMIT 10`,
                { replacements: filters, type: QueryTypes.SELECT }
            ),
            userModel.findAll({
                where: recentWhere,
                include: [
                    { model: roleModel, as: "role", attributes: ["id", "name"] },
                    { model: stateModel, as: "state", attributes: ["id", "stateName"] },
                    { model: districtModel, as: "district", attributes: ["id", "name"] },
                    { model: subDistrictModel, as: "subDistrict", attributes: ["id", "name"] },
                    { model: blockModel, as: "block", attributes: ["id", "name"] },
                    { model: gramPanchayatModel, as: "gramPanchayat", attributes: ["id", "name"] },
                    { model: villageMasterModel, as: "village", attributes: ["id", "name"] },
                ],
                order: [["createdAt", "DESC"]],
                limit: 5,
            }),
            fetchChildBreakdown(activeLevel, filters),
            includeMap ? fetchMapLayer(activeLevel, filters) : null,
            includeMap ? fetchSelectedBoundary(filters) : null,
        ]);

        const malePop = toNum(villageAgg?.totalMalePopulation);
        const femalePop = toNum(villageAgg?.totalFemalePopulation);

        const data = {
            filters: { ...filters, activeLevel, breadcrumb },
            summary: {
                countries: toNum(countryRow?.total),
                states: toNum(stateRow?.total),
                districts: toNum(districtRow?.total),
                subDistricts: toNum(subDistrictRow?.total),
                blocks: toNum(blockRow?.total),
                gramPanchayats: toNum(gpRow?.total),
                villages: toNum(villageAgg?.total),
                geoCoverage: {
                    statesWithGeojson: toNum(stateRow?.withGeojson),
                    districtsWithGeojson: toNum(districtRow?.withGeojson),
                    subDistrictsWithGeojson: toNum(subDistrictRow?.withGeojson),
                    blocksWithGeojson: toNum(blockRow?.withGeojson),
                    villagesWithGeojson: toNum(villageAgg?.withGeojson),
                },
            },
            users: {
                total: toNum(userAgg?.total),
                active: toNum(userAgg?.active),
                inactive: toNum(userAgg?.inactive),
                byRole: {
                    admin: toNum(userAgg?.admins),
                    spoc: toNum(userAgg?.spocs),
                    stakeholder: toNum(userAgg?.stakeholders),
                    villager: toNum(userAgg?.villagers),
                },
                spocByType: {
                    SINGLE: toNum(userAgg?.spocSingle),
                    MULTIPLE: toNum(userAgg?.spocMultiple),
                },
                villagersByGender: {
                    MALE: toNum(userAgg?.maleVillagers),
                    FEMALE: toNum(userAgg?.femaleVillagers),
                    OTHER: toNum(userAgg?.otherVillagers),
                },
                villagersByCategory: categoryRows,
            },
            villageStats: {
                totalMalePopulation: malePop,
                totalFemalePopulation: femalePop,
                totalPopulation: malePop + femalePop,
                totalArea: Math.round(toNum(villageAgg?.totalArea) * 100) / 100,
                totalHospital: toNum(villageAgg?.totalHospital),
                totalSchool: toNum(villageAgg?.totalSchool),
                primarySchool: toNum(villageAgg?.primarySchool),
                secondarySchool: toNum(villageAgg?.secondarySchool),
                totalRoads: toNum(villageAgg?.totalRoads),
                totalShops: toNum(villageAgg?.totalShops),
                topCrops: aggregateJsonTags(tagRows, "crops"),
                topDiseases: aggregateJsonTags(tagRows, "diseases"),
            },
            breakdown,
            recentUsers: recentUsersRaw.map((u) => maskUserSensitiveFields(u.get({ plain: true }))),
            ...(includeMap && {
                map: {
                    activeLevel,
                    selectedBoundary,
                    featureCollection: mapFeatures,
                },
            }),
        };

        return ResponseService.success(res, "Dashboard data fetched successfully", data);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const getDashboardMap = async (req, res) => {
    try {
        const parsed = parseFilters(req.query);
        if (parsed.error) return ResponseService.badRequest(res, parsed.error);
        const { filters } = parsed;

        const level = req.query.level ? String(req.query.level).toLowerCase() : resolveActiveLevel(filters);
        if (!MAP_LEVELS.includes(level)) {
            return ResponseService.badRequest(res, `level must be one of ${MAP_LEVELS.join(", ")}`);
        }

        const rawLimit = req.query.limit ? parseInt(req.query.limit, 10) : null;
        if (rawLimit !== null && (!Number.isInteger(rawLimit) || rawLimit < 1)) {
            return ResponseService.badRequest(res, "limit must be a positive integer");
        }
        const hasVillageParent = Boolean(filters.districtId || filters.subDistrictId || filters.blockId || filters.gramPanchayatId || filters.villageId);
        const villageLimit = hasVillageParent ? rawLimit : Math.min(rawLimit || 1000, 5000);

        if (level === "all") {
            const [states, districts, subDistricts, blocks, villages] = await Promise.all([
                fetchMapLayer("state", filters, rawLimit),
                filters.stateId || filters.districtId || filters.subDistrictId || filters.blockId || filters.villageId
                    ? fetchMapLayer("district", filters, rawLimit)
                    : { type: "FeatureCollection", features: [] },
                filters.districtId || filters.subDistrictId || filters.blockId || filters.villageId
                    ? fetchMapLayer("subdistrict", filters, rawLimit)
                    : { type: "FeatureCollection", features: [] },
                filters.subDistrictId || filters.blockId || filters.villageId
                    ? fetchMapLayer("block", filters, rawLimit)
                    : { type: "FeatureCollection", features: [] },
                filters.blockId || filters.gramPanchayatId || filters.villageId
                    ? fetchMapLayer("village", filters, rawLimit)
                    : { type: "FeatureCollection", features: [] },
            ]);
            return ResponseService.success(res, "Map GeoJSON fetched successfully", {
                activeLevel: resolveActiveLevel(filters),
                states,
                districts,
                subDistricts,
                blocks,
                villages,
            });
        }

        const featureCollection = await fetchMapLayer(level, filters, level === "village" ? villageLimit : rawLimit);
        return ResponseService.success(res, "Map GeoJSON fetched successfully", {
            level,
            count: featureCollection.features.length,
            featureCollection,
        });
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};
