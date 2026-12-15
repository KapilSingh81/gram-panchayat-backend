import { Op } from "sequelize";
import serviceIssueModel, { SERVICE_ISSUE_STATUSES } from "../model/serviceIssueModel.js";
import userModel from "../model/userModel.js";
import { roleModel } from "../model/roleModel.js";
import { categoryModel } from "../model/categoryModel.js";
import villageMasterModel from "../model/villageMasterModel.js";
import gramPanchayatModel from "../model/gramPanchayatModel.js";
import blockModel from "../model/blockModel.js";
import subDistrictModel from "../model/subDistrictModel.js";
import districtModel from "../model/districtModel.js";
import stateModel from "../model/stateModel.js";
import ResponseService from "../utils/httpService.js";
import { maskUserSensitiveFields } from "../utils/helper.js";
import { requireAuthContext } from "../utils/authContext.js";
import { paginateModel } from "../utils/paginationService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const STATUS_ALIASES = {
    PENDING: "PENDING",
    OPEN: "PENDING",
    COMPLETED: "COMPLETED",
    COMPLETE: "COMPLETED",
    CLOSE: "COMPLETED",
    CLOSED: "COMPLETED",
    CANCELLED: "CANCELLED",
    CANCEL: "CANCELLED",
};

export const normalizeServiceStatus = (value) => {
    if (typeof value !== "string") return null;
    return STATUS_ALIASES[value.trim().toUpperCase()] || null;
};

export const ISSUE_INCLUDE = [
    { model: categoryModel, as: "category", attributes: ["id", "category_name", "remarks"] },
    {
        model: userModel,
        as: "villager",
        attributes: ["id", "fullName", "firstName", "lastName", "villagerCode", "phoneNumber", "gender", "villageId"],
    },
    { model: userModel, as: "spoc", attributes: ["id", "fullName", "username", "phoneNumber"] },
    { model: villageMasterModel, as: "village", attributes: ["id", "name", "village_code"] },
    { model: gramPanchayatModel, as: "gramPanchayat", attributes: ["id", "name"] },
    { model: blockModel, as: "block", attributes: ["id", "name"] },
    { model: subDistrictModel, as: "subDistrict", attributes: ["id", "name"] },
    { model: districtModel, as: "district", attributes: ["id", "name"] },
    { model: stateModel, as: "state", attributes: ["id", "stateName"] },
];

export const formatServiceIssue = (issue) => {
    const plain = issue.get ? issue.get({ plain: true }) : { ...issue };
    if (plain.villager) plain.villager = maskUserSensitiveFields(plain.villager);
    if (plain.spoc) plain.spoc = maskUserSensitiveFields(plain.spoc);
    return plain;
};

const isValidDateOnly = (str) => {
    if (!DATE_REGEX.test(str)) return false;
    const parsed = new Date(`${str}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === str;
};

const resolveVillageHierarchy = async (villageId) => {
    const village = await villageMasterModel.findOne({
        where: { id: villageId, is_deleted: false, status: true },
    });
    if (!village) return { notFound: "Village not found or inactive" };

    let gramPanchayatId = village.gramPanchayatId || null;
    let blockId = village.blockId || null;

    if (gramPanchayatId) {
        const gp = await gramPanchayatModel.findOne({
            where: { id: gramPanchayatId, is_deleted: false },
            attributes: ["id", "blockId"],
        });
        if (gp && !blockId) blockId = gp.blockId;
    }

    let subDistrictId = null;
    if (blockId) {
        const block = await blockModel.findOne({
            where: { id: blockId },
            attributes: ["id", "subDistrictId"],
        });
        subDistrictId = block?.subDistrictId || null;
    }

    let districtId = null;
    if (subDistrictId) {
        const subDistrict = await subDistrictModel.findOne({
            where: { id: subDistrictId },
            attributes: ["id", "districtId"],
        });
        districtId = subDistrict?.districtId || null;
    }

    let stateId = null;
    if (districtId) {
        const district = await districtModel.findOne({
            where: { id: districtId },
            attributes: ["id", "stateId"],
        });
        stateId = district?.stateId || null;
    }

    return {
        location: {
            villageId: village.id,
            gramPanchayatId,
            blockId,
            subDistrictId,
            districtId,
            stateId,
        },
    };
};

const generateIssueNumber = async (attempt = 0) => {
    const count = await serviceIssueModel.count();
    return `SRV-${String(count + 1 + attempt).padStart(5, "0")}`;
};

const buildStatusPatch = (newStatus, statusRemarks, userId) => {
    const now = new Date();
    const patch = {
        status: newStatus,
        updatedBy: userId,
    };
    if (statusRemarks !== undefined) {
        patch.statusRemarks = typeof statusRemarks === "string" && statusRemarks.trim() ? statusRemarks.trim() : null;
    }
    if (newStatus === "COMPLETED") {
        patch.completedAt = now;
        patch.cancelledAt = null;
    } else if (newStatus === "CANCELLED") {
        patch.cancelledAt = now;
        patch.completedAt = null;
    } else {
        patch.completedAt = null;
        patch.cancelledAt = null;
    }
    return patch;
};

const resolveVillageSpocId = async (villageId) => {
    if (!villageId) return null;
    const spocRole = await roleModel.findOne({
        where: { name: { [Op.iLike]: "spoc" }, is_deleted: false },
        attributes: ["id"],
    });
    if (!spocRole) return null;

    const spoc = await userModel.findOne({
        where: {
            roleId: spocRole.id,
            is_deleted: false,
            status: true,
            villageIds: { [Op.contains]: [villageId] },
        },
        attributes: ["id"],
        order: [["createdAt", "ASC"]],
    });
    return spoc?.id || null;
};

export const createServiceIssue = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        if (!auth.isSpoc && !auth.isAdmin && !auth.isVillager) {
            return ResponseService.forbidden(res, "Only Villagers, SPOC, or Admin can issue services");
        }

        let { villageId, villagerId, categoryId, remarks, spocId } = req.body;

        if (auth.isVillager) {
            if (!auth.user.villageId) {
                return ResponseService.badRequest(res, "No village is assigned to your villager account");
            }
            if (villageId && String(villageId).trim() !== auth.user.villageId) {
                return ResponseService.forbidden(res, "You can only issue services for your own village");
            }
            if (villagerId && String(villagerId).trim() !== auth.user.id) {
                return ResponseService.forbidden(res, "You can only issue services for yourself");
            }
            villageId = auth.user.villageId;
            villagerId = auth.user.id;
        } else if (auth.isSpoc) {
            if (auth.spocVillageIds.length === 0) {
                return ResponseService.forbidden(res, "No villages are assigned to your SPOC account");
            }
            if (!villageId && auth.spocVillageIds.length === 1) {
                villageId = auth.spocVillageIds[0];
            }
        }

        if (!villageId || !UUID_REGEX.test(String(villageId))) {
            return ResponseService.badRequest(res, "Valid villageId is required");
        }
        if (auth.isSpoc && !auth.spocVillageIds.includes(villageId)) {
            return ResponseService.forbidden(res, "You are not authorized to issue services for this village");
        }

        if (!villagerId || !UUID_REGEX.test(String(villagerId))) {
            return ResponseService.badRequest(res, "Valid villagerId is required");
        }
        if (!categoryId || !UUID_REGEX.test(String(categoryId))) {
            return ResponseService.badRequest(res, "Valid categoryId is required");
        }
        if (typeof remarks !== "string" || !remarks.trim()) {
            return ResponseService.badRequest(res, "Remarks is required");
        }

        const villageResolved = await resolveVillageHierarchy(villageId);
        if (villageResolved.notFound) {
            return ResponseService.notFound(res, villageResolved.notFound);
        }

        const villager = auth.isVillager
            ? auth.user
            : await userModel.findOne({
                where: { id: villagerId, is_deleted: false },
                include: [{ model: roleModel, as: "role", attributes: ["id", "name"] }],
            });
        if (!auth.isVillager && (!villager || villager.role?.name?.toLowerCase() !== "villager")) {
            return ResponseService.notFound(res, "Villager not found");
        }
        if (villager.status === false) {
            return ResponseService.badRequest(res, "Selected villager is inactive");
        }
        if (villager.villageId !== villageId) {
            return ResponseService.badRequest(res, "Selected villager does not belong to the selected village");
        }

        const category = await categoryModel.findOne({
            where: { id: categoryId, is_deleted: false, status: true },
        });
        if (!category) {
            return ResponseService.notFound(res, "Service category not found or inactive");
        }

        let assignedSpocId = null;
        if (auth.isVillager) {
            assignedSpocId = await resolveVillageSpocId(villageId);
        } else {
            assignedSpocId = auth.user.id;
            if (auth.isAdmin && spocId) {
                if (!UUID_REGEX.test(String(spocId))) {
                    return ResponseService.badRequest(res, "Invalid spocId");
                }
                const targetSpoc = await userModel.findOne({
                    where: { id: spocId, is_deleted: false },
                    include: [{ model: roleModel, as: "role", attributes: ["id", "name"] }],
                });
                if (!targetSpoc || targetSpoc.role?.name?.toLowerCase() !== "spoc") {
                    return ResponseService.notFound(res, "SPOC not found");
                }
                assignedSpocId = targetSpoc.id;
            }
        }

        let created;
        for (let attempt = 0; attempt < 3; attempt++) {
            const issueNumber = await generateIssueNumber(attempt);
            try {
                created = await serviceIssueModel.create({
                    issueNumber,
                    spocId: assignedSpocId,
                    villagerId: villager.id,
                    categoryId: category.id,
                    ...villageResolved.location,
                    remarks: remarks.trim(),
                    status: "PENDING",
                });
                break;
            } catch (err) {
                const retry = err.name === "SequelizeUniqueConstraintError" && attempt < 2;
                if (!retry) throw err;
            }
        }

        const populated = await serviceIssueModel.findOne({
            where: { id: created.id },
            include: ISSUE_INCLUDE,
        });
        return ResponseService.created(res, formatServiceIssue(populated), "Service issued successfully");
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const listServiceIssues = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        if (!auth.isSpoc && !auth.isAdmin && !auth.isVillager) {
            return ResponseService.forbidden(res, "Only Villagers, SPOC, or Admin can view service issues");
        }

        const where = { is_deleted: false };

        if (auth.isVillager) {
            if (req.query.villagerId && req.query.villagerId !== auth.user.id) {
                return ResponseService.forbidden(res, "You can only view your own service issues");
            }
            if (req.query.villageId) {
                if (!UUID_REGEX.test(req.query.villageId)) {
                    return ResponseService.badRequest(res, "Invalid villageId");
                }
                if (auth.user.villageId && req.query.villageId !== auth.user.villageId) {
                    return ResponseService.forbidden(res, "You do not have access to this village");
                }
            }
            where.villagerId = auth.user.id;
        } else if (auth.isSpoc) {
            if (auth.spocVillageIds.length === 0) {
                if (req.query.page !== undefined || req.query.limit !== undefined) {
                    return ResponseService.success(res, "Success", {
                        items: [],
                        pagination: { page: 1, limit: 50, total: 0, total_pages: 0, has_next: false, has_prev: false },
                    });
                }
                return ResponseService.success(res, "Success", []);
            }
            if (req.query.villageId) {
                if (!UUID_REGEX.test(req.query.villageId)) {
                    return ResponseService.badRequest(res, "Invalid villageId");
                }
                if (!auth.spocVillageIds.includes(req.query.villageId)) {
                    return ResponseService.forbidden(res, "You do not have access to this village");
                }
                where.villageId = req.query.villageId;
            } else {
                where.villageId = { [Op.in]: auth.spocVillageIds };
            }
        } else {
            if (req.query.villageId) {
                if (!UUID_REGEX.test(req.query.villageId)) return ResponseService.badRequest(res, "Invalid villageId");
                where.villageId = req.query.villageId;
            }
            if (req.query.spocId) {
                if (!UUID_REGEX.test(req.query.spocId)) return ResponseService.badRequest(res, "Invalid spocId");
                where.spocId = req.query.spocId;
            }
        }

        if (!auth.isVillager && req.query.villagerId) {
            if (!UUID_REGEX.test(req.query.villagerId)) return ResponseService.badRequest(res, "Invalid villagerId");
            where.villagerId = req.query.villagerId;
        }

        if (req.query.categoryId) {
            if (!UUID_REGEX.test(req.query.categoryId)) return ResponseService.badRequest(res, "Invalid categoryId");
            where.categoryId = req.query.categoryId;
        }

        if (req.query.status) {
            const normalized = normalizeServiceStatus(req.query.status);
            if (!normalized) {
                return ResponseService.badRequest(res, `status must be one of ${SERVICE_ISSUE_STATUSES.join(", ")}`);
            }
            where.status = normalized;
        }

        if (req.query.fromDate || req.query.toDate) {
            const createdRange = {};
            if (req.query.fromDate) {
                if (!isValidDateOnly(req.query.fromDate)) {
                    return ResponseService.badRequest(res, "fromDate must be YYYY-MM-DD");
                }
                createdRange[Op.gte] = new Date(`${req.query.fromDate}T00:00:00+05:30`);
            }
            if (req.query.toDate) {
                if (!isValidDateOnly(req.query.toDate)) {
                    return ResponseService.badRequest(res, "toDate must be YYYY-MM-DD");
                }
                createdRange[Op.lte] = new Date(`${req.query.toDate}T23:59:59.999+05:30`);
            }
            where.createdAt = createdRange;
        }

        if (req.query.search && String(req.query.search).trim()) {
            const q = `%${String(req.query.search).trim()}%`;
            where[Op.or] = [
                { issueNumber: { [Op.iLike]: q } },
                { remarks: { [Op.iLike]: q } },
                { "$villager.fullName$": { [Op.iLike]: q } },
                { "$villager.villagerCode$": { [Op.iLike]: q } },
                { "$category.category_name$": { [Op.iLike]: q } },
                { "$village.name$": { [Op.iLike]: q } },
            ];
        }

        const queryOptions = {
            where,
            include: ISSUE_INCLUDE,
            order: [["createdAt", "DESC"]],
            subQuery: false,
        };

        if (req.query.page !== undefined || req.query.limit !== undefined) {
            const { items, pagination } = await paginateModel(serviceIssueModel, queryOptions, req.query);
            return ResponseService.success(res, "Success", {
                items: items.map(formatServiceIssue),
                pagination,
            });
        }

        const issues = await serviceIssueModel.findAll(queryOptions);
        return ResponseService.success(res, "Success", issues.map(formatServiceIssue));
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const getServiceIssueById = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        if (!auth.isSpoc && !auth.isAdmin && !auth.isVillager) {
            return ResponseService.forbidden(res, "Only Villagers, SPOC, or Admin can view service issues");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid service issue id");

        const issue = await serviceIssueModel.findOne({
            where: { id, is_deleted: false },
            include: ISSUE_INCLUDE,
        });
        if (!issue) return ResponseService.notFound(res, "Service issue not found");

        if (auth.isVillager && issue.villagerId !== auth.user.id) {
            return ResponseService.forbidden(res, "You do not have access to this service issue");
        }
        if (auth.isSpoc && !auth.spocVillageIds.includes(issue.villageId)) {
            return ResponseService.forbidden(res, "You do not have access to this service issue");
        }

        return ResponseService.success(res, "Success", formatServiceIssue(issue));
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateServiceIssue = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        if (!auth.isSpoc && !auth.isAdmin && !auth.isVillager) {
            return ResponseService.forbidden(res, "Only Villagers, SPOC, or Admin can update service issues");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid service issue id");

        const issue = await serviceIssueModel.findOne({ where: { id, is_deleted: false } });
        if (!issue) return ResponseService.notFound(res, "Service issue not found");

        if (auth.isVillager) {
            if (issue.villagerId !== auth.user.id) {
                return ResponseService.forbidden(res, "You can only update your own service issues");
            }
            if (issue.status !== "PENDING") {
                return ResponseService.badRequest(res, "Only pending service issues can be edited");
            }
        }
        if (auth.isSpoc && !auth.spocVillageIds.includes(issue.villageId)) {
            return ResponseService.forbidden(res, "You do not have access to this service issue");
        }

        const patch = { updatedBy: auth.user.id };

        if (req.body.categoryId !== undefined) {
            if (!UUID_REGEX.test(String(req.body.categoryId))) {
                return ResponseService.badRequest(res, "Invalid categoryId");
            }
            const category = await categoryModel.findOne({
                where: { id: req.body.categoryId, is_deleted: false, status: true },
            });
            if (!category) return ResponseService.notFound(res, "Service category not found or inactive");
            patch.categoryId = category.id;
        }

        if (req.body.remarks !== undefined) {
            if (typeof req.body.remarks !== "string" || !req.body.remarks.trim()) {
                return ResponseService.badRequest(res, "Remarks cannot be empty");
            }
            patch.remarks = req.body.remarks.trim();
        }

        if (req.body.status !== undefined) {
            const normalized = normalizeServiceStatus(req.body.status);
            if (!normalized) {
                return ResponseService.badRequest(res, `status must be one of ${SERVICE_ISSUE_STATUSES.join(", ")}`);
            }
            if (auth.isVillager && normalized === "COMPLETED") {
                return ResponseService.forbidden(res, "Villagers can only cancel a pending service issue");
            }
            Object.assign(patch, buildStatusPatch(normalized, req.body.statusRemarks, auth.user.id));
        } else if (req.body.statusRemarks !== undefined) {
            patch.statusRemarks = typeof req.body.statusRemarks === "string" && req.body.statusRemarks.trim()
                ? req.body.statusRemarks.trim()
                : null;
        }

        await issue.update(patch);

        const populated = await serviceIssueModel.findOne({
            where: { id: issue.id },
            include: ISSUE_INCLUDE,
        });
        return ResponseService.success(res, "Service issue updated successfully", formatServiceIssue(populated));
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateServiceIssueStatus = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        if (!auth.isSpoc && !auth.isAdmin && !auth.isVillager) {
            return ResponseService.forbidden(res, "Only Villagers, SPOC, or Admin can update service issue status");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid service issue id");

        const issue = await serviceIssueModel.findOne({ where: { id, is_deleted: false } });
        if (!issue) return ResponseService.notFound(res, "Service issue not found");

        if (auth.isVillager) {
            if (issue.villagerId !== auth.user.id) {
                return ResponseService.forbidden(res, "You can only update your own service issues");
            }
            if (issue.status !== "PENDING") {
                return ResponseService.badRequest(res, "Only pending service issues can be cancelled");
            }
        }
        if (auth.isSpoc && !auth.spocVillageIds.includes(issue.villageId)) {
            return ResponseService.forbidden(res, "You do not have access to this service issue");
        }

        const normalized = normalizeServiceStatus(req.body.status);
        if (!normalized) {
            return ResponseService.badRequest(res, `status must be one of ${SERVICE_ISSUE_STATUSES.join(", ")}`);
        }
        if (auth.isVillager && normalized !== "CANCELLED") {
            return ResponseService.forbidden(res, "Villagers can only cancel their own pending service issues");
        }

        await issue.update(buildStatusPatch(normalized, req.body.statusRemarks, auth.user.id));

        const populated = await serviceIssueModel.findOne({
            where: { id: issue.id },
            include: ISSUE_INCLUDE,
        });
        return ResponseService.success(res, "Service issue status updated successfully", formatServiceIssue(populated));
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const deleteServiceIssue = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        if (!auth.isSpoc && !auth.isAdmin && !auth.isVillager) {
            return ResponseService.forbidden(res, "Only Villagers, SPOC, or Admin can delete service issues");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid service issue id");

        const issue = await serviceIssueModel.findOne({ where: { id, is_deleted: false } });
        if (!issue) return ResponseService.notFound(res, "Service issue not found");

        if (auth.isVillager) {
            if (issue.villagerId !== auth.user.id) {
                return ResponseService.forbidden(res, "You can only delete your own service issues");
            }
            if (issue.status !== "PENDING") {
                return ResponseService.badRequest(res, "Only pending service issues can be deleted");
            }
        }
        if (auth.isSpoc && !auth.spocVillageIds.includes(issue.villageId)) {
            return ResponseService.forbidden(res, "You do not have access to this service issue");
        }

        await issue.update({ is_deleted: true, updatedBy: auth.user.id });
        return ResponseService.success(res, "Service issue deleted successfully");
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};
