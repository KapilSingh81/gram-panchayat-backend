import { Op, QueryTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import serviceIssueModel from "../model/serviceIssueModel.js";
import userModel from "../model/userModel.js";
import { roleModel } from "../model/roleModel.js";
import villageMasterModel from "../model/villageMasterModel.js";
import gramPanchayatModel from "../model/gramPanchayatModel.js";
import blockModel from "../model/blockModel.js";
import subDistrictModel from "../model/subDistrictModel.js";
import districtModel from "../model/districtModel.js";
import stateModel from "../model/stateModel.js";
import ResponseService from "../utils/httpService.js";
import { maskUserSensitiveFields } from "../utils/helper.js";
import { requireAuthContext } from "../utils/authContext.js";
import { ISSUE_INCLUDE, formatServiceIssue } from "./serviceIssueController.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const isValidDateOnly = (str) => {
    if (!DATE_REGEX.test(str)) return false;
    const parsed = new Date(`${str}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === str;
};

const toNum = (v) => Number(v || 0);

const resolveSpocVillageScope = async (req, res, auth) => {
    const queryVillageId = req.query.villageId ? String(req.query.villageId).trim() : null;
    if (queryVillageId && !UUID_REGEX.test(queryVillageId)) {
        ResponseService.badRequest(res, "Invalid villageId");
        return null;
    }

    if (auth.isSpoc) {
        if (queryVillageId && !auth.spocVillageIds.includes(queryVillageId)) {
            ResponseService.forbidden(res, "You do not have access to this village");
            return null;
        }
        return {
            assignedVillageIds: auth.spocVillageIds,
            targetVillageIds: queryVillageId ? [queryVillageId] : auth.spocVillageIds,
        };
    }

    // Admin scope (optionally filtered by spocId and/or villageId)
    let assignedVillageIds = null;
    if (req.query.spocId) {
        const spocId = String(req.query.spocId).trim();
        if (!UUID_REGEX.test(spocId)) {
            ResponseService.badRequest(res, "Invalid spocId");
            return null;
        }
        const spoc = await userModel.findOne({
            where: { id: spocId, is_deleted: false },
            include: [{ model: roleModel, as: "role", attributes: ["id", "name"] }],
        });
        if (!spoc || spoc.role?.name?.toLowerCase() !== "spoc") {
            ResponseService.notFound(res, "SPOC not found");
            return null;
        }
        assignedVillageIds = Array.isArray(spoc.villageIds) ? spoc.villageIds : [];
    }

    if (queryVillageId) {
        if (assignedVillageIds && !assignedVillageIds.includes(queryVillageId)) {
            ResponseService.badRequest(res, "Selected village does not belong to this SPOC");
            return null;
        }
        return {
            assignedVillageIds: assignedVillageIds ?? [queryVillageId],
            targetVillageIds: [queryVillageId],
        };
    }

    return {
        assignedVillageIds,
        targetVillageIds: assignedVillageIds,
    };
};

export const getSpocDashboard = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        if (!auth.isSpoc && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only SPOC or Admin can access the SPOC dashboard");
        }

        const scope = await resolveSpocVillageScope(req, res, auth);
        if (!scope) return;

        const categoryId = req.query.categoryId ? String(req.query.categoryId).trim() : null;
        if (categoryId && !UUID_REGEX.test(String(categoryId))) {
            return ResponseService.badRequest(res, "Invalid categoryId");
        }

        const fromDate = req.query.fromDate ? String(req.query.fromDate).trim() : null;
        const toDate = req.query.toDate ? String(req.query.toDate).trim() : null;
        if (fromDate && !isValidDateOnly(fromDate)) {
            return ResponseService.badRequest(res, "fromDate must be YYYY-MM-DD");
        }
        if (toDate && !isValidDateOnly(toDate)) {
            return ResponseService.badRequest(res, "toDate must be YYYY-MM-DD");
        }

        const assignedVillages = scope.assignedVillageIds === null
            ? await villageMasterModel.findAll({
                where: { is_deleted: false, status: true },
                attributes: ["id", "name", "village_code", "gramPanchayatId", "blockId"],
                order: [["name", "ASC"]],
            })
            : scope.assignedVillageIds.length > 0
                ? await villageMasterModel.findAll({
                    where: { id: scope.assignedVillageIds, is_deleted: false },
                    attributes: ["id", "name", "village_code", "gramPanchayatId", "blockId"],
                    order: [["name", "ASC"]],
                })
                : [];

        const hasEmptyTarget = Array.isArray(scope.targetVillageIds) && scope.targetVillageIds.length === 0;

        // Build SQL conditions for service_issues
        const siConds = [];
        const replacements = {};
        if (hasEmptyTarget) {
            siConds.push("1 = 0");
        } else if (Array.isArray(scope.targetVillageIds)) {
            siConds.push(`si."villageId" IN (:villageIds)`);
            replacements.villageIds = scope.targetVillageIds;
        }
        if (categoryId) {
            siConds.push(`si."categoryId" = :categoryId`);
            replacements.categoryId = categoryId;
        }
        if (fromDate) {
            siConds.push(`si."createdAt" >= (:fromDate || ' 00:00:00+05:30')::timestamptz`);
            replacements.fromDate = fromDate;
        }
        if (toDate) {
            siConds.push(`si."createdAt" <= (:toDate || ' 23:59:59.999+05:30')::timestamptz`);
            replacements.toDate = toDate;
        }

        const siWhereSql = siConds.length ? `AND ${siConds.join(" AND ")}` : "";
        const catFilterSql = categoryId ? `AND c."id" = :categoryId` : "";

        // Build Sequelize where for latest 5 services & villager count
        const latestWhere = { is_deleted: false };
        if (Array.isArray(scope.targetVillageIds)) {
            latestWhere.villageId = { [Op.in]: scope.targetVillageIds };
        }
        if (categoryId) {
            latestWhere.categoryId = categoryId;
        }
        if (fromDate || toDate) {
            latestWhere.createdAt = {};
            if (fromDate) latestWhere.createdAt[Op.gte] = new Date(`${fromDate}T00:00:00+05:30`);
            if (toDate) latestWhere.createdAt[Op.lte] = new Date(`${toDate}T23:59:59.999+05:30`);
        }

        const villagerWhereSql = hasEmptyTarget
            ? "AND 1 = 0"
            : Array.isArray(scope.targetVillageIds)
                ? `AND u."villageId" IN (:villageIds)`
                : "";

        const [
            [summaryRow],
            [villagerCountRow],
            chartRows,
            latestRaw,
        ] = await Promise.all([
            dbConnect.query(
                `SELECT COUNT(*)::int AS "total",
                        COUNT(*) FILTER (WHERE si."status" = 'PENDING')::int AS "pending",
                        COUNT(*) FILTER (WHERE si."status" = 'COMPLETED')::int AS "completed",
                        COUNT(*) FILTER (WHERE si."status" = 'CANCELLED')::int AS "cancelled"
                 FROM service_issues si
                 WHERE si."is_deleted" = false
                   ${siWhereSql}`,
                { replacements, type: QueryTypes.SELECT }
            ),
            dbConnect.query(
                `SELECT COUNT(*)::int AS "total"
                 FROM user_master u
                 JOIN role_master r ON r."id" = u."roleId" AND r."is_deleted" = false
                 WHERE u."is_deleted" = false
                   AND u."status" = true
                   AND LOWER(r."name") = 'villager'
                   ${villagerWhereSql}`,
                { replacements, type: QueryTypes.SELECT }
            ),
            dbConnect.query(
                `SELECT c."id" AS "categoryId",
                        c."category_name" AS "serviceName",
                        COUNT(si."id") FILTER (WHERE si."status" = 'PENDING')::int AS "open",
                        COUNT(si."id") FILTER (WHERE si."status" = 'COMPLETED')::int AS "close",
                        COUNT(si."id") FILTER (WHERE si."status" = 'CANCELLED')::int AS "cancel",
                        COUNT(si."id")::int AS "total"
                 FROM category_master c
                 LEFT JOIN service_issues si
                   ON si."categoryId" = c."id"
                  AND si."is_deleted" = false
                  ${siWhereSql}
                 WHERE c."is_deleted" = false
                   AND (c."status" = true OR si."id" IS NOT NULL)
                   ${catFilterSql}
                 GROUP BY c."id", c."category_name"
                 ORDER BY "total" DESC, c."category_name" ASC`,
                { replacements, type: QueryTypes.SELECT }
            ),
            hasEmptyTarget
                ? Promise.resolve([])
                : serviceIssueModel.findAll({
                    where: latestWhere,
                    include: ISSUE_INCLUDE,
                    order: [["createdAt", "DESC"]],
                    limit: 5,
                }),
        ]);

        return ResponseService.success(res, "SPOC dashboard fetched successfully", {
            assignedVillages,
            filters: {
                villageId: req.query.villageId || null,
                categoryId: categoryId || null,
                fromDate,
                toDate,
            },
            summary: {
                total: toNum(summaryRow?.total),
                pending: toNum(summaryRow?.pending),
                completed: toNum(summaryRow?.completed),
                cancelled: toNum(summaryRow?.cancelled),
                totalVillagers: toNum(villagerCountRow?.total),
                assignedVillagesCount: assignedVillages.length,
            },
            serviceChart: chartRows.map((row) => ({
                categoryId: row.categoryId,
                serviceName: row.serviceName,
                open: toNum(row.open),
                close: toNum(row.close),
                cancel: toNum(row.cancel),
                total: toNum(row.total),
            })),
            latestServices: latestRaw.map(formatServiceIssue),
        });
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const getSpocVillages = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        if (!auth.isSpoc && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only SPOC or Admin can access SPOC villages");
        }

        const scope = await resolveSpocVillageScope(req, res, auth);
        if (!scope) return;

        const where = { is_deleted: false, status: true };
        if (Array.isArray(scope.assignedVillageIds)) {
            if (scope.assignedVillageIds.length === 0) {
                return ResponseService.success(res, "Success", []);
            }
            where.id = { [Op.in]: scope.assignedVillageIds };
        }

        const villages = await villageMasterModel.findAll({
            where,
            attributes: ["id", "name", "village_code", "blockId", "gramPanchayatId"],
            include: [
                {
                    model: gramPanchayatModel,
                    as: "gramPanchayat",
                    attributes: ["id", "name", "blockId"],
                    required: false,
                },
                {
                    model: blockModel,
                    as: "block",
                    attributes: ["id", "name", "subDistrictId"],
                    required: false,
                },
            ],
            order: [["name", "ASC"]],
        });

        return ResponseService.success(res, "Success", villages);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const getSpocVillagers = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        if (!auth.isSpoc && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only SPOC or Admin can access SPOC villagers");
        }

        const scope = await resolveSpocVillageScope(req, res, auth);
        if (!scope) return;

        if (Array.isArray(scope.targetVillageIds) && scope.targetVillageIds.length === 0) {
            return ResponseService.success(res, "Success", []);
        }

        const villagerRole = await roleModel.findOne({
            where: { name: { [Op.iLike]: "villager" }, is_deleted: false },
            attributes: ["id"],
        });
        if (!villagerRole) {
            return ResponseService.notFound(res, "Villager role not found");
        }

        const where = {
            roleId: villagerRole.id,
            is_deleted: false,
        };

        if (Array.isArray(scope.targetVillageIds)) {
            where.villageId = { [Op.in]: scope.targetVillageIds };
        }

        if (req.query.status !== undefined && req.query.status !== "") {
            if (req.query.status !== "true" && req.query.status !== "false") {
                return ResponseService.badRequest(res, "Invalid status filter");
            }
            where.status = req.query.status === "true";
        } else {
            where.status = true;
        }

        if (req.query.search && String(req.query.search).trim()) {
            const q = `%${String(req.query.search).trim()}%`;
            where[Op.or] = [
                { fullName: { [Op.iLike]: q } },
                { firstName: { [Op.iLike]: q } },
                { lastName: { [Op.iLike]: q } },
                { villagerCode: { [Op.iLike]: q } },
                { voterId: { [Op.iLike]: q } },
            ];
        }

        const villagers = await userModel.findAll({
            where,
            attributes: [
                "id",
                "fullName",
                "firstName",
                "lastName",
                "fatherHusbandName",
                "villagerCode",
                "phoneNumber",
                "gender",
                "category",
                "villageId",
                "gramPanchayatId",
                "blockId",
                "subDistrictId",
                "districtId",
                "stateId",
                "status",
                "createdAt",
            ],
            include: [
                { model: villageMasterModel, as: "village", attributes: ["id", "name", "village_code"] },
                { model: gramPanchayatModel, as: "gramPanchayat", attributes: ["id", "name"] },
                { model: blockModel, as: "block", attributes: ["id", "name"] },
                { model: subDistrictModel, as: "subDistrict", attributes: ["id", "name"] },
                { model: districtModel, as: "district", attributes: ["id", "name"] },
                { model: stateModel, as: "state", attributes: ["id", "stateName"] },
            ],
            order: [["fullName", "ASC"]],
        });

        return ResponseService.success(
            res,
            "Success",
            villagers.map((v) => maskUserSensitiveFields(v.get({ plain: true })))
        );
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};
