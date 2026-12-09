import { Op } from "sequelize";
import villagerFamilyMemberModel from "../model/villagerFamilyMemberModel.js";
import userModel, { GENDERS } from "../model/userModel.js";
import ResponseService from "../utils/httpService.js";
import { requireAuthContext } from "../utils/authContext.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_REGEX = /^\d{10}$/;

const formatMember = (member) => {
    const plain = member.get ? member.get({ plain: true }) : { ...member };
    return {
        ...plain,
        residingStatus: plain.isInVillage ? "IN_VILLAGE" : "OUT_OF_VILLAGE",
    };
};

const parseIsInVillage = (body, fallback = true) => {
    if (body.residingStatus !== undefined) {
        const status = String(body.residingStatus).trim().toUpperCase();
        if (status === "IN_VILLAGE") return true;
        if (status === "OUT_OF_VILLAGE") return false;
        return null;
    }
    if (body.isInVillage !== undefined) {
        if (typeof body.isInVillage === "boolean") return body.isInVillage;
        const val = String(body.isInVillage).trim().toLowerCase();
        if (val === "true") return true;
        if (val === "false") return false;
        return null;
    }
    return fallback;
};

const resolveTargetVillager = async (req, res, auth, requireForCreate = false) => {
    if (auth.isVillager) {
        return auth.user;
    }
    if (!auth.isAdmin && !auth.isSpoc) {
        ResponseService.forbidden(res, "Only Villagers, SPOC, or Admin can access family members");
        return null;
    }

    const candidateId = req.body?.villagerId || req.query?.villagerId || null;
    if (!candidateId) {
        if (requireForCreate || auth.isSpoc) {
            ResponseService.badRequest(res, "villagerId is required");
            return null;
        }
        return null;
    }
    if (!UUID_REGEX.test(String(candidateId))) {
        ResponseService.badRequest(res, "Invalid villagerId");
        return null;
    }

    const villager = await userModel.findOne({
        where: { id: candidateId, is_deleted: false },
    });
    if (!villager) {
        ResponseService.notFound(res, "Villager not found");
        return null;
    }
    if (auth.isSpoc && !auth.spocVillageIds.includes(villager.villageId)) {
        ResponseService.forbidden(res, "You do not have access to this villager");
        return null;
    }
    return villager;
};

const validateMemberPayload = (body, current = null) => {
    const isCreate = !current;
    const updates = {};

    if (body.name !== undefined || isCreate) {
        const name = String(body.name ?? "").trim();
        if (!name) return { error: "Family member name is required" };
        updates.name = name;
    }

    if (body.relation !== undefined || isCreate) {
        const relation = String(body.relation ?? "").trim();
        if (!relation) return { error: "Relation is required" };
        updates.relation = relation;
    }

    if (body.age !== undefined || isCreate) {
        const age = Number(body.age);
        if (body.age === "" || body.age === null || body.age === undefined || !Number.isInteger(age) || age < 0 || age > 130) {
            return { error: "Age must be a whole number between 0 and 130" };
        }
        updates.age = age;
    }

    if (body.gender !== undefined) {
        if (!body.gender) {
            updates.gender = null;
        } else {
            const g = String(body.gender).trim().toUpperCase();
            if (!GENDERS.includes(g)) {
                return { error: `Gender must be one of ${GENDERS.join(", ")}` };
            }
            updates.gender = g;
        }
    }

    const parsedInVillage = parseIsInVillage(body, current ? current.isInVillage : true);
    if (parsedInVillage === null) {
        return { error: "isInVillage must be boolean or residingStatus must be IN_VILLAGE / OUT_OF_VILLAGE" };
    }
    updates.isInVillage = parsedInVillage;

    if (body.currentLocation !== undefined) {
        const loc = String(body.currentLocation ?? "").trim();
        updates.currentLocation = loc || null;
    }
    if (updates.isInVillage === true && body.currentLocation === undefined) {
        updates.currentLocation = null;
    }

    if (body.occupation !== undefined) {
        const occ = String(body.occupation ?? "").trim();
        updates.occupation = occ || null;
    }

    if (body.education !== undefined) {
        const edu = String(body.education ?? "").trim();
        updates.education = edu || null;
    }

    if (body.phoneNumber !== undefined) {
        const phone = String(body.phoneNumber ?? "").trim();
        if (phone && !PHONE_REGEX.test(phone)) {
            return { error: "Phone number must be 10 digits" };
        }
        updates.phoneNumber = phone || null;
    }

    if (body.notes !== undefined) {
        const notes = String(body.notes ?? "").trim();
        updates.notes = notes || null;
    }

    return { updates };
};

export const listFamilyMembers = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        const targetVillager = await resolveTargetVillager(req, res, auth, false);
        if (auth.isVillager && !targetVillager) return;
        if ((auth.isSpoc || req.query?.villagerId) && !targetVillager) return;

        const where = { is_deleted: false };
        if (targetVillager) where.villagerId = targetVillager.id;

        if (req.query.residingStatus) {
            const status = String(req.query.residingStatus).trim().toUpperCase();
            if (status === "IN_VILLAGE") where.isInVillage = true;
            else if (status === "OUT_OF_VILLAGE") where.isInVillage = false;
            else return ResponseService.badRequest(res, "Invalid residingStatus");
        } else if (req.query.isInVillage !== undefined && req.query.isInVillage !== "") {
            where.isInVillage = String(req.query.isInVillage).trim().toLowerCase() === "true";
        }

        if (req.query.search && String(req.query.search).trim()) {
            const q = `%${String(req.query.search).trim()}%`;
            where[Op.or] = [
                { name: { [Op.iLike]: q } },
                { relation: { [Op.iLike]: q } },
                { occupation: { [Op.iLike]: q } },
                { currentLocation: { [Op.iLike]: q } },
            ];
        }

        const members = await villagerFamilyMemberModel.findAll({
            where,
            order: [["createdAt", "DESC"]],
        });

        const formatted = members.map(formatMember);
        const inVillage = formatted.filter((m) => m.isInVillage).length;
        const outOfVillage = formatted.length - inVillage;

        return ResponseService.success(res, "Family members fetched successfully", {
            items: formatted,
            summary: {
                total: formatted.length,
                inVillage,
                outOfVillage,
            },
        });
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const createFamilyMember = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Villagers or Admin can add family members");
        }

        const villager = await resolveTargetVillager(req, res, auth, true);
        if (!villager) return;

        const { error, updates } = validateMemberPayload(req.body, null);
        if (error) return ResponseService.badRequest(res, error);

        const created = await villagerFamilyMemberModel.create({
            villagerId: villager.id,
            ...updates,
        });

        return ResponseService.success(
            res,
            "Family member added successfully",
            formatMember(created),
            201
        );
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const updateFamilyMember = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Villagers or Admin can update family members");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid family member ID");

        const member = await villagerFamilyMemberModel.findOne({
            where: { id, is_deleted: false },
        });
        if (!member) return ResponseService.notFound(res, "Family member not found");

        if (auth.isVillager && member.villagerId !== auth.user.id) {
            return ResponseService.forbidden(res, "You can only update your own family members");
        }

        const { error, updates } = validateMemberPayload(req.body, member);
        if (error) return ResponseService.badRequest(res, error);

        await member.update(updates);
        return ResponseService.success(
            res,
            "Family member updated successfully",
            formatMember(member)
        );
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const deleteFamilyMember = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Villagers or Admin can delete family members");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid family member ID");

        const member = await villagerFamilyMemberModel.findOne({
            where: { id, is_deleted: false },
        });
        if (!member) return ResponseService.notFound(res, "Family member not found");

        if (auth.isVillager && member.villagerId !== auth.user.id) {
            return ResponseService.forbidden(res, "You can only delete your own family members");
        }

        await member.update({ is_deleted: true });
        return ResponseService.success(res, "Family member removed successfully");
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};
