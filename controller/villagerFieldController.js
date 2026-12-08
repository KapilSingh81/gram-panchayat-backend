import { Op } from "sequelize";
import villagerFieldModel from "../model/villagerFieldModel.js";
import userModel from "../model/userModel.js";
import villageMasterModel from "../model/villageMasterModel.js";
import gramPanchayatModel from "../model/gramPanchayatModel.js";
import blockModel from "../model/blockModel.js";
import districtModel from "../model/districtModel.js";
import stateModel from "../model/stateModel.js";
import ResponseService from "../utils/httpService.js";
import { requireAuthContext } from "../utils/authContext.js";
import { maskPhone } from "../utils/helper.js";
import { normalizeGeofencePolygon } from "../utils/geojsonValidator.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const FIELD_INCLUDE = [
    {
        model: userModel,
        as: "villager",
        attributes: ["id", "fullName", "firstName", "lastName", "villagerCode", "phoneNumber", "villageId"],
    },
    { model: villageMasterModel, as: "village", attributes: ["id", "name", "village_code"] },
    { model: gramPanchayatModel, as: "gramPanchayat", attributes: ["id", "name"] },
    { model: blockModel, as: "block", attributes: ["id", "name"] },
    { model: districtModel, as: "district", attributes: ["id", "name"] },
    { model: stateModel, as: "state", attributes: ["id", "stateName"] },
];

const formatField = (field) => {
    const plain = field.get ? field.get({ plain: true }) : { ...field };
    if (plain.villager?.phoneNumber) {
        plain.villager = {
            ...plain.villager,
            phoneNumber: maskPhone(plain.villager.phoneNumber),
        };
    }
    plain.area_hectare = plain.area_hectare !== undefined && plain.area_hectare !== null
        ? Number(plain.area_hectare)
        : 0;
    return plain;
};

const toFeatureCollection = (fields) => ({
    type: "FeatureCollection",
    features: fields.map((f) => ({
        type: "Feature",
        id: f.id,
        properties: {
            id: f.id,
            villagerId: f.villagerId,
            plot_no: f.plot_no,
            khata_no: f.khata_no,
            area_hectare: Number(f.area_hectare || 0),
            owner_name: f.owner_name,
            guardian_name: f.guardian_name,
            residence: f.residence,
            villageName: f.village?.name || null,
            isActive: f.isActive,
        },
        geometry: f.geojson,
    })),
});

const pickBodyValue = (body, snakeKey, camelKey) => {
    if (body[snakeKey] !== undefined) return body[snakeKey];
    if (body[camelKey] !== undefined) return body[camelKey];
    return undefined;
};

const parseBool = (val, fallback) => {
    if (val === undefined || val === null || val === "") return fallback;
    if (typeof val === "boolean") return val;
    return String(val).trim().toLowerCase() === "true";
};

const resolveTargetVillager = async (req, res, auth, requireSingleForCreate = false) => {
    if (auth.isVillager) {
        return auth.user;
    }
    if (!auth.isAdmin) {
        ResponseService.forbidden(res, "Only Villagers or Admin can manage field geofences");
        return null;
    }

    const candidateId = req.body?.villagerId || req.query?.villagerId || null;
    if (!candidateId) {
        if (requireSingleForCreate) {
            ResponseService.badRequest(res, "villagerId is required when Admin creates a field geofence");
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
    return villager;
};

const validateFieldPayload = (body, current = null) => {
    const isCreate = !current;
    const updates = {};

    const rawPlot = pickBodyValue(body, "plot_no", "plotNo");
    if (rawPlot !== undefined || isCreate) {
        const plot_no = String(rawPlot ?? "").trim();
        if (!plot_no) return { error: "plot_no is required" };
        updates.plot_no = plot_no;
    }

    const rawKhata = pickBodyValue(body, "khata_no", "khataNo");
    if (rawKhata !== undefined || isCreate) {
        const khata_no = String(rawKhata ?? "").trim();
        if (!khata_no) return { error: "khata_no is required" };
        updates.khata_no = khata_no;
    }

    const rawArea = pickBodyValue(body, "area_hectare", "areaHectare");
    if (rawArea !== undefined || isCreate) {
        const areaNum = Number(rawArea);
        if (rawArea === "" || rawArea === null || rawArea === undefined || !Number.isFinite(areaNum) || areaNum <= 0) {
            return { error: "area_hectare must be a positive number" };
        }
        updates.area_hectare = Number(areaNum.toFixed(4));
    }

    const rawOwner = pickBodyValue(body, "owner_name", "ownerName");
    if (rawOwner !== undefined || isCreate) {
        const owner_name = String(rawOwner ?? "").trim();
        if (!owner_name) return { error: "owner_name is required" };
        updates.owner_name = owner_name;
    }

    const rawGuardian = pickBodyValue(body, "guardian_name", "guardianName");
    if (rawGuardian !== undefined || isCreate) {
        const guardian_name = String(rawGuardian ?? "").trim();
        if (!guardian_name) return { error: "guardian_name is required" };
        updates.guardian_name = guardian_name;
    }

    const rawResidence = body.residence;
    if (rawResidence !== undefined || isCreate) {
        const residence = String(rawResidence ?? "").trim();
        if (!residence) return { error: "residence is required" };
        updates.residence = residence;
    }

    const rawGeo = body.geojson ?? body.geofence ?? body.geometry;
    if (rawGeo !== undefined || isCreate) {
        const geoResult = normalizeGeofencePolygon(rawGeo);
        if (geoResult.error) return { error: geoResult.error };
        updates.geojson = geoResult.geometry;
    }

    if (body.isActive !== undefined) {
        updates.isActive = parseBool(body.isActive, current?.isActive ?? true);
    }

    return { updates };
};

export const listVillagerFields = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Villagers or Admin can view field geofences");
        }

        const targetVillager = await resolveTargetVillager(req, res, auth, false);
        if (auth.isVillager && !targetVillager) return;
        if (req.query?.villagerId && !targetVillager) return;

        const where = { is_deleted: false };
        if (targetVillager) where.villagerId = targetVillager.id;

        if (req.query.search && String(req.query.search).trim()) {
            const q = `%${String(req.query.search).trim()}%`;
            where[Op.or] = [
                { plot_no: { [Op.iLike]: q } },
                { khata_no: { [Op.iLike]: q } },
                { owner_name: { [Op.iLike]: q } },
                { guardian_name: { [Op.iLike]: q } },
                { residence: { [Op.iLike]: q } },
            ];
        }

        const fields = await villagerFieldModel.findAll({
            where,
            include: FIELD_INCLUDE,
            order: [["createdAt", "DESC"]],
        });

        const formatted = fields.map(formatField);

        let villageBoundary = null;
        let villageName = null;
        if (targetVillager?.villageId) {
            const village = await villageMasterModel.scope("withGeojson").findOne({
                where: { id: targetVillager.villageId, is_deleted: false },
                attributes: ["id", "name", "village_code", "geojson"],
            });
            if (village) {
                villageName = village.name;
                if (village.geojson) {
                    villageBoundary = {
                        id: village.id,
                        name: village.name,
                        village_code: village.village_code,
                        geometry: village.geojson,
                    };
                }
            }
        }

        const farmerProfile = targetVillager
            ? {
                id: targetVillager.id,
                fullName: targetVillager.fullName || "",
                fatherHusbandName: targetVillager.fatherHusbandName || "",
                address: targetVillager.address || "",
                khasraNumber: targetVillager.khasraNumber || "",
                villageId: targetVillager.villageId || null,
                villageName,
            }
            : null;

        return ResponseService.success(res, "Field geofences fetched successfully", {
            items: formatted,
            featureCollection: toFeatureCollection(formatted),
            villageBoundary,
            farmerProfile,
        });
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const getVillagerField = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Access denied");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid field ID");

        const field = await villagerFieldModel.findOne({
            where: { id, is_deleted: false },
            include: FIELD_INCLUDE,
        });
        if (!field) return ResponseService.notFound(res, "Field geofence not found");
        if (auth.isVillager && field.villagerId !== auth.user.id) {
            return ResponseService.forbidden(res, "You can only view your own field geofences");
        }

        return ResponseService.success(res, "Field geofence fetched successfully", formatField(field));
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const createVillagerField = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Villagers or Admin can create field geofences");
        }

        const villager = await resolveTargetVillager(req, res, auth, true);
        if (!villager) return;

        const { error, updates } = validateFieldPayload(req.body, null);
        if (error) return ResponseService.badRequest(res, error);

        const created = await villagerFieldModel.create({
            villagerId: villager.id,
            stateId: villager.stateId || null,
            districtId: villager.districtId || null,
            subDistrictId: villager.subDistrictId || null,
            blockId: villager.blockId || null,
            gramPanchayatId: villager.gramPanchayatId || null,
            villageId: villager.villageId || null,
            ...updates,
            isActive: updates.isActive ?? true,
        });

        const full = await villagerFieldModel.findByPk(created.id, { include: FIELD_INCLUDE });
        return ResponseService.success(
            res,
            "Field geofence created successfully",
            formatField(full),
            201
        );
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const updateVillagerField = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Access denied");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid field ID");

        const field = await villagerFieldModel.findOne({
            where: { id, is_deleted: false },
        });
        if (!field) return ResponseService.notFound(res, "Field geofence not found");
        if (auth.isVillager && field.villagerId !== auth.user.id) {
            return ResponseService.forbidden(res, "You can only update your own field geofences");
        }

        const { error, updates } = validateFieldPayload(req.body, field);
        if (error) return ResponseService.badRequest(res, error);

        await field.update(updates);
        const full = await villagerFieldModel.findByPk(field.id, { include: FIELD_INCLUDE });
        return ResponseService.success(res, "Field geofence updated successfully", formatField(full));
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const deleteVillagerField = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Access denied");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid field ID");

        const field = await villagerFieldModel.findOne({
            where: { id, is_deleted: false },
        });
        if (!field) return ResponseService.notFound(res, "Field geofence not found");
        if (auth.isVillager && field.villagerId !== auth.user.id) {
            return ResponseService.forbidden(res, "You can only delete your own field geofences");
        }

        await field.update({ is_deleted: true, isActive: false });
        return ResponseService.success(res, "Field geofence deleted successfully");
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};
