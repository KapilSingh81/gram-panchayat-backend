import fs from "fs";
import path from "path";
import { Op } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import cropProductModel from "../model/cropProductModel.js";
import cropOrderModel, { ORDER_STATUSES } from "../model/cropOrderModel.js";
import cropOrderItemModel from "../model/cropOrderItemModel.js";
import customerModel from "../model/customerModel.js";
import userModel from "../model/userModel.js";
import villageMasterModel from "../model/villageMasterModel.js";
import gramPanchayatModel from "../model/gramPanchayatModel.js";
import blockModel from "../model/blockModel.js";
import districtModel from "../model/districtModel.js";
import stateModel from "../model/stateModel.js";
import ResponseService from "../utils/httpService.js";
import { requireAuthContext } from "../utils/authContext.js";
import { paginateModel } from "../utils/paginationService.js";
import { maskPhone } from "../utils/helper.js";
import {
    CROP_CATEGORIES,
    CROP_UNITS,
    QUALITY_GRADES,
    convertUnitQuantity,
    normalizeCropUnit,
    validateAndNormalizePriceTiers,
} from "../utils/unitConverter.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const toStoredPath = (file) => `/${file.path.replace(/\\/g, "/")}`;
const removeFiles = (files) =>
    (Array.isArray(files) ? files : []).forEach((f) => fs.unlink(f.path, () => {}));
const removeStoredImage = (stored) => {
    if (stored && typeof stored === "string" && stored.startsWith("/uploads/crops/")) {
        fs.unlink(path.join(process.cwd(), stored.slice(1)), () => {});
    }
};

const parseBool = (val, fallback) => {
    if (val === undefined || val === null || val === "") return fallback;
    if (typeof val === "boolean") return val;
    return String(val).trim().toLowerCase() === "true";
};

const isValidDateOnly = (str) => {
    if (!DATE_REGEX.test(str)) return false;
    const parsed = new Date(`${str}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === str;
};

const PRODUCT_INCLUDE = [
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

const formatProduct = (product) => {
    const plain = product.get ? product.get({ plain: true }) : { ...product };
    if (plain.villager?.phoneNumber) {
        plain.villager = {
            ...plain.villager,
            phoneNumber: maskPhone(plain.villager.phoneNumber),
        };
    }
    return plain;
};

const formatOrder = (order) => {
    const plain = order.get ? order.get({ plain: true }) : { ...order };
    if (plain.villager?.phoneNumber) {
        plain.villager = {
            ...plain.villager,
            phoneNumber: maskPhone(plain.villager.phoneNumber),
        };
    }
    return plain;
};

const resolveTargetVillagerId = async (req, res, auth, requireSingleForCreate = false) => {
    if (auth.isVillager) {
        return auth.user.id;
    }
    if (!auth.isAdmin) {
        ResponseService.forbidden(res, "Only Villagers or Admin can access the Villager Portal");
        return null;
    }
    const candidateId = req.body?.villagerId || req.query?.villagerId || null;
    if (!candidateId) {
        if (requireSingleForCreate) {
            ResponseService.badRequest(res, "villagerId is required when Admin creates a crop product");
            return null;
        }
        return null; // Admin viewing across all villagers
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
    return villager.id;
};

const ALLOWED_STATUS_TRANSITIONS = {
    ORDER_PLACED: ["CONFIRMED", "PACKED", "SHIPPED", "CANCELLED"],
    CONFIRMED: ["PACKED", "SHIPPED", "OUT_FOR_DELIVERY", "CANCELLED"],
    PACKED: ["SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"],
    SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED"],
    OUT_FOR_DELIVERY: ["DELIVERED"],
};

export const getVillagerDashboard = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Villagers or Admin can access the Villager dashboard");
        }

        const villagerId = await resolveTargetVillagerId(req, res, auth, false);
        if (auth.isVillager && !villagerId) return;
        if (req.query?.villagerId && !villagerId) return;

        const productWhere = { is_deleted: false, ...(villagerId && { villagerId }) };
        const orderWhere = {
            is_deleted: false,
            orderStatus: { [Op.ne]: "PAYMENT_PENDING" },
            ...(villagerId && { villagerId }),
        };

        const [products, orders] = await Promise.all([
            cropProductModel.findAll({
                where: productWhere,
                order: [["createdAt", "DESC"]],
            }),
            cropOrderModel.findAll({
                where: orderWhere,
                include: [
                    { model: customerModel, as: "customer", attributes: ["id", "fullName", "phoneNumber"] },
                    { model: cropOrderItemModel, as: "items" },
                ],
                order: [["createdAt", "DESC"]],
            }),
        ]);

        const activeProducts = products.filter((p) => p.isActive).length;
        const outOfStockProducts = products.filter((p) => Number(p.stockQuantity) <= 0).length;
        const lowStockProducts = products
            .filter((p) => Number(p.stockQuantity) > 0 && Number(p.stockQuantity) <= 10)
            .slice(0, 5)
            .map((p) => ({
                id: p.id,
                cropName: p.cropName,
                stockQuantity: p.stockQuantity,
                stockUnit: p.stockUnit,
            }));

        const statusCounts = {
            ORDER_PLACED: 0,
            CONFIRMED: 0,
            PACKED: 0,
            SHIPPED: 0,
            OUT_FOR_DELIVERY: 0,
            DELIVERED: 0,
            CANCELLED: 0,
        };

        let totalRevenue = 0;
        const cropRevenueMap = new Map();

        for (const order of orders) {
            if (statusCounts[order.orderStatus] !== undefined) {
                statusCounts[order.orderStatus] += 1;
            }
            if (order.orderStatus !== "CANCELLED") {
                totalRevenue += Number(order.totalAmount || 0);
                for (const item of order.items || []) {
                    const prev = cropRevenueMap.get(item.cropName) || {
                        cropName: item.cropName,
                        ordersCount: 0,
                        revenue: 0,
                    };
                    prev.ordersCount += Number(item.itemCount || 1);
                    prev.revenue = Number((prev.revenue + Number(item.lineTotal || 0)).toFixed(2));
                    cropRevenueMap.set(item.cropName, prev);
                }
            }
        }

        const pendingActionOrders =
            statusCounts.ORDER_PLACED + statusCounts.CONFIRMED + statusCounts.PACKED;
        const inTransitOrders = statusCounts.SHIPPED + statusCounts.OUT_FOR_DELIVERY;

        const topCrops = Array.from(cropRevenueMap.values())
            .sort((a, b) => b.revenue - a.revenue)
            .slice(0, 6);

        return ResponseService.success(res, "Villager dashboard fetched successfully", {
            summary: {
                totalProducts: products.length,
                activeProducts,
                outOfStockProducts,
                totalOrders: orders.length,
                pendingActionOrders,
                inTransitOrders,
                deliveredOrders: statusCounts.DELIVERED,
                cancelledOrders: statusCounts.CANCELLED,
                totalRevenue: Number(totalRevenue.toFixed(2)),
            },
            statusBreakdown: Object.entries(statusCounts).map(([status, count]) => ({
                status,
                count,
            })),
            topCrops,
            lowStockProducts,
            recentOrders: orders.slice(0, 8).map(formatOrder),
        });
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const listMyCropProducts = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Villagers or Admin can access crop products");
        }

        const villagerId = await resolveTargetVillagerId(req, res, auth, false);
        if (auth.isVillager && !villagerId) return;
        if (req.query?.villagerId && !villagerId) return;

        const where = { is_deleted: false };
        if (villagerId) where.villagerId = villagerId;

        if (req.query.cropCategory) {
            const cat = String(req.query.cropCategory).trim().toUpperCase();
            if (!CROP_CATEGORIES.includes(cat)) {
                return ResponseService.badRequest(res, "Invalid cropCategory");
            }
            where.cropCategory = cat;
        }
        if (req.query.isActive !== undefined && req.query.isActive !== "") {
            where.isActive = parseBool(req.query.isActive, true);
        }
        if (req.query.search && String(req.query.search).trim()) {
            const q = `%${String(req.query.search).trim()}%`;
            where[Op.or] = [
                { cropName: { [Op.iLike]: q } },
                { variety: { [Op.iLike]: q } },
                { description: { [Op.iLike]: q } },
            ];
        }

        const { items, pagination } = await paginateModel(
            cropProductModel,
            {
                where,
                include: PRODUCT_INCLUDE,
                order: [["createdAt", "DESC"]],
            },
            req.query
        );

        return ResponseService.success(res, "Crop products fetched successfully", {
            items: items.map(formatProduct),
            pagination: { ...pagination, totalPages: pagination.total_pages },
        });
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const getMyCropProduct = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Access denied");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid product ID");

        const product = await cropProductModel.findOne({
            where: { id, is_deleted: false },
            include: PRODUCT_INCLUDE,
        });
        if (!product) return ResponseService.notFound(res, "Crop product not found");
        if (auth.isVillager && product.villagerId !== auth.user.id) {
            return ResponseService.forbidden(res, "You can only view your own crop products");
        }

        return ResponseService.success(res, "Crop product fetched successfully", formatProduct(product));
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const createCropProduct = async (req, res) => {
    let saved = false;
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Villagers or Admin can add crops");
        }

        const villagerId = await resolveTargetVillagerId(req, res, auth, true);
        if (!villagerId) return;

        const villager =
            villagerId === auth.user.id
                ? auth.user
                : await userModel.findOne({ where: { id: villagerId, is_deleted: false } });
        if (!villager) return ResponseService.notFound(res, "Villager not found");

        const cropName = typeof req.body.cropName === "string" ? req.body.cropName.trim() : "";
        if (!cropName) return ResponseService.badRequest(res, "Crop name is required");

        const cropCategory = req.body.cropCategory
            ? String(req.body.cropCategory).trim().toUpperCase()
            : "GRAINS";
        if (!CROP_CATEGORIES.includes(cropCategory)) {
            return ResponseService.badRequest(
                res,
                `cropCategory must be one of ${CROP_CATEGORIES.join(", ")}`
            );
        }

        const stockUnit = normalizeCropUnit(req.body.stockUnit || "KG");
        if (!stockUnit) {
            return ResponseService.badRequest(
                res,
                `Invalid stockUnit. Supported units: ${CROP_UNITS.join(", ")}`
            );
        }

        const stockQuantity = Number(req.body.stockQuantity);
        if (!Number.isFinite(stockQuantity) || stockQuantity < 0) {
            return ResponseService.badRequest(res, "stockQuantity must be a non-negative number");
        }

        const qualityGrade = req.body.qualityGrade
            ? String(req.body.qualityGrade).trim().toUpperCase()
            : "GRADE_A";
        if (!QUALITY_GRADES.includes(qualityGrade)) {
            return ResponseService.badRequest(
                res,
                `qualityGrade must be one of ${QUALITY_GRADES.join(", ")}`
            );
        }

        let harvestDate = null;
        if (req.body.harvestDate) {
            const hd = String(req.body.harvestDate).trim();
            if (!isValidDateOnly(hd)) {
                return ResponseService.badRequest(res, "harvestDate must be YYYY-MM-DD");
            }
            harvestDate = hd;
        }

        let shelfLifeDays = null;
        if (req.body.shelfLifeDays !== undefined && req.body.shelfLifeDays !== "") {
            const parsed = Number(req.body.shelfLifeDays);
            if (!Number.isInteger(parsed) || parsed < 1) {
                return ResponseService.badRequest(res, "shelfLifeDays must be a positive integer");
            }
            shelfLifeDays = parsed;
        }

        const tierResult = validateAndNormalizePriceTiers(req.body.priceTiers, stockUnit);
        if (tierResult.error) {
            return ResponseService.badRequest(res, tierResult.error);
        }

        let basePricePerUnit = Number(req.body.basePricePerUnit);
        if (!Number.isFinite(basePricePerUnit) || basePricePerUnit <= 0) {
            const firstTier = tierResult.tiers[0];
            const equivalentInStockUnit = convertUnitQuantity(
                firstTier.quantity,
                firstTier.unit,
                stockUnit
            );
            basePricePerUnit =
                equivalentInStockUnit && equivalentInStockUnit > 0
                    ? Number((firstTier.price / equivalentInStockUnit).toFixed(2))
                    : firstTier.price;
        }

        const uploadedImages = Array.isArray(req.files) ? req.files.map(toStoredPath) : [];

        const created = await cropProductModel.create({
            villagerId: villager.id,
            stateId: villager.stateId || null,
            districtId: villager.districtId || null,
            subDistrictId: villager.subDistrictId || null,
            blockId: villager.blockId || null,
            gramPanchayatId: villager.gramPanchayatId || null,
            villageId: villager.villageId || null,
            cropName,
            cropCategory,
            variety: req.body.variety ? String(req.body.variety).trim() : null,
            description: req.body.description ? String(req.body.description).trim() : null,
            qualityGrade,
            isOrganic: parseBool(req.body.isOrganic, false),
            harvestDate,
            stockQuantity: Number(stockQuantity.toFixed(3)),
            stockUnit,
            basePricePerUnit: Number(basePricePerUnit.toFixed(2)),
            priceTiers: tierResult.tiers,
            images: uploadedImages,
            shelfLifeDays,
            minOrderNote: req.body.minOrderNote ? String(req.body.minOrderNote).trim() : null,
            isActive: parseBool(req.body.isActive, true),
        });

        saved = true;
        const full = await cropProductModel.findByPk(created.id, { include: PRODUCT_INCLUDE });
        return ResponseService.success(
            res,
            "Crop product added to marketplace successfully",
            formatProduct(full),
            201
        );
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    } finally {
        if (!saved) removeFiles(req.files);
    }
};

export const updateCropProduct = async (req, res) => {
    let saved = false;
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Access denied");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid product ID");

        const product = await cropProductModel.findOne({ where: { id, is_deleted: false } });
        if (!product) return ResponseService.notFound(res, "Crop product not found");
        if (auth.isVillager && product.villagerId !== auth.user.id) {
            return ResponseService.forbidden(res, "You can only update your own crop products");
        }

        const updates = {};

        if (req.body.cropName !== undefined) {
            const cropName = String(req.body.cropName || "").trim();
            if (!cropName) return ResponseService.badRequest(res, "Crop name cannot be empty");
            updates.cropName = cropName;
        }
        if (req.body.cropCategory !== undefined) {
            const cat = String(req.body.cropCategory).trim().toUpperCase();
            if (!CROP_CATEGORIES.includes(cat)) {
                return ResponseService.badRequest(res, "Invalid cropCategory");
            }
            updates.cropCategory = cat;
        }
        if (req.body.variety !== undefined) {
            updates.variety = req.body.variety ? String(req.body.variety).trim() : null;
        }
        if (req.body.description !== undefined) {
            updates.description = req.body.description ? String(req.body.description).trim() : null;
        }
        if (req.body.qualityGrade !== undefined) {
            const grade = String(req.body.qualityGrade).trim().toUpperCase();
            if (!QUALITY_GRADES.includes(grade)) {
                return ResponseService.badRequest(res, "Invalid qualityGrade");
            }
            updates.qualityGrade = grade;
        }
        if (req.body.isOrganic !== undefined) {
            updates.isOrganic = parseBool(req.body.isOrganic, product.isOrganic);
        }
        if (req.body.harvestDate !== undefined) {
            if (!req.body.harvestDate) {
                updates.harvestDate = null;
            } else {
                const hd = String(req.body.harvestDate).trim();
                if (!isValidDateOnly(hd)) {
                    return ResponseService.badRequest(res, "harvestDate must be YYYY-MM-DD");
                }
                updates.harvestDate = hd;
            }
        }
        if (req.body.shelfLifeDays !== undefined) {
            if (req.body.shelfLifeDays === "" || req.body.shelfLifeDays === null) {
                updates.shelfLifeDays = null;
            } else {
                const parsed = Number(req.body.shelfLifeDays);
                if (!Number.isInteger(parsed) || parsed < 1) {
                    return ResponseService.badRequest(res, "shelfLifeDays must be a positive integer");
                }
                updates.shelfLifeDays = parsed;
            }
        }
        if (req.body.minOrderNote !== undefined) {
            updates.minOrderNote = req.body.minOrderNote ? String(req.body.minOrderNote).trim() : null;
        }
        if (req.body.isActive !== undefined) {
            updates.isActive = parseBool(req.body.isActive, product.isActive);
        }

        const nextStockUnit = req.body.stockUnit
            ? normalizeCropUnit(req.body.stockUnit)
            : product.stockUnit;
        if (!nextStockUnit) {
            return ResponseService.badRequest(res, "Invalid stockUnit");
        }
        updates.stockUnit = nextStockUnit;

        if (req.body.stockQuantity !== undefined) {
            const qty = Number(req.body.stockQuantity);
            if (!Number.isFinite(qty) || qty < 0) {
                return ResponseService.badRequest(res, "stockQuantity must be a non-negative number");
            }
            updates.stockQuantity = Number(qty.toFixed(3));
        }

        if (req.body.priceTiers !== undefined) {
            const tierResult = validateAndNormalizePriceTiers(req.body.priceTiers, nextStockUnit);
            if (tierResult.error) return ResponseService.badRequest(res, tierResult.error);
            updates.priceTiers = tierResult.tiers;

            const firstTier = tierResult.tiers[0];
            const equiv = convertUnitQuantity(firstTier.quantity, firstTier.unit, nextStockUnit);
            updates.basePricePerUnit =
                equiv && equiv > 0 ? Number((firstTier.price / equiv).toFixed(2)) : firstTier.price;
        }

        if (req.body.basePricePerUnit !== undefined && req.body.basePricePerUnit !== "") {
            const bp = Number(req.body.basePricePerUnit);
            if (Number.isFinite(bp) && bp > 0) updates.basePricePerUnit = Number(bp.toFixed(2));
        }

        // Image updates: keep retained images + append newly uploaded ones
        let retainedImages = product.images || [];
        if (req.body.existingImages !== undefined) {
            let parsedExisting = req.body.existingImages;
            if (typeof parsedExisting === "string") {
                try {
                    parsedExisting = JSON.parse(parsedExisting);
                } catch {
                    parsedExisting = [];
                }
            }
            if (Array.isArray(parsedExisting)) {
                const removed = retainedImages.filter((img) => !parsedExisting.includes(img));
                removed.forEach(removeStoredImage);
                retainedImages = parsedExisting.filter((img) => typeof img === "string");
            }
        }
        const newlyUploaded = Array.isArray(req.files) ? req.files.map(toStoredPath) : [];
        if (req.body.existingImages !== undefined || newlyUploaded.length > 0) {
            updates.images = [...retainedImages, ...newlyUploaded].slice(0, 5);
        }

        await product.update(updates);
        saved = true;

        const full = await cropProductModel.findByPk(product.id, { include: PRODUCT_INCLUDE });
        return ResponseService.success(res, "Crop product updated successfully", formatProduct(full));
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    } finally {
        if (!saved) removeFiles(req.files);
    }
};

export const updateCropStock = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Access denied");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid product ID");

        const product = await cropProductModel.findOne({ where: { id, is_deleted: false } });
        if (!product) return ResponseService.notFound(res, "Crop product not found");
        if (auth.isVillager && product.villagerId !== auth.user.id) {
            return ResponseService.forbidden(res, "You can only update your own crop stock");
        }

        const updates = {};
        if (req.body.stockQuantity !== undefined) {
            const qty = Number(req.body.stockQuantity);
            if (!Number.isFinite(qty) || qty < 0) {
                return ResponseService.badRequest(res, "stockQuantity must be a non-negative number");
            }
            updates.stockQuantity = Number(qty.toFixed(3));
        }
        if (req.body.isActive !== undefined) {
            updates.isActive = parseBool(req.body.isActive, product.isActive);
        }

        await product.update(updates);
        return ResponseService.success(res, "Stock updated successfully", formatProduct(product));
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const deleteCropProduct = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Access denied");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid product ID");

        const product = await cropProductModel.findOne({ where: { id, is_deleted: false } });
        if (!product) return ResponseService.notFound(res, "Crop product not found");
        if (auth.isVillager && product.villagerId !== auth.user.id) {
            return ResponseService.forbidden(res, "You can only delete your own crop products");
        }

        await product.update({ is_deleted: true, isActive: false });
        return ResponseService.success(res, "Crop product deleted successfully");
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const listVillagerOrders = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Villagers or Admin can view villager orders");
        }

        const villagerId = await resolveTargetVillagerId(req, res, auth, false);
        if (auth.isVillager && !villagerId) return;
        if (req.query?.villagerId && !villagerId) return;

        const where = {
            is_deleted: false,
            orderStatus: { [Op.ne]: "PAYMENT_PENDING" },
        };
        if (villagerId) where.villagerId = villagerId;

        if (req.query.orderStatus) {
            const status = String(req.query.orderStatus).trim().toUpperCase();
            if (!ORDER_STATUSES.includes(status)) {
                return ResponseService.badRequest(res, "Invalid orderStatus");
            }
            where.orderStatus = status;
        }
        if (req.query.search && String(req.query.search).trim()) {
            const q = `%${String(req.query.search).trim()}%`;
            where[Op.or] = [
                { orderNumber: { [Op.iLike]: q } },
                { shippingAddress: { [Op.iLike]: q } },
            ];
        }

        const { items, pagination } = await paginateModel(
            cropOrderModel,
            {
                where,
                include: [
                    { model: customerModel, as: "customer", attributes: ["id", "fullName", "phoneNumber"] },
                    {
                        model: userModel,
                        as: "villager",
                        attributes: ["id", "fullName", "villagerCode", "phoneNumber"],
                    },
                    { model: cropOrderItemModel, as: "items" },
                ],
                order: [["createdAt", "DESC"]],
            },
            req.query
        );

        return ResponseService.success(res, "Orders fetched successfully", {
            items: items.map(formatOrder),
            pagination: { ...pagination, totalPages: pagination.total_pages },
        });
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const getVillagerOrder = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isVillager && !auth.isAdmin) {
            return ResponseService.forbidden(res, "Access denied");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid order ID");

        const order = await cropOrderModel.findOne({
            where: { id, is_deleted: false },
            include: [
                { model: customerModel, as: "customer", attributes: ["id", "fullName", "phoneNumber"] },
                {
                    model: userModel,
                    as: "villager",
                    attributes: ["id", "fullName", "villagerCode", "phoneNumber"],
                },
                { model: cropOrderItemModel, as: "items" },
            ],
        });
        if (!order) return ResponseService.notFound(res, "Order not found");
        if (auth.isVillager && order.villagerId !== auth.user.id) {
            return ResponseService.forbidden(res, "You can only view your own orders");
        }

        return ResponseService.success(res, "Order fetched successfully", formatOrder(order));
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const updateVillagerOrderStatus = async (req, res) => {
    const t = await dbConnect.transaction();
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) {
            await t.rollback();
            return;
        }
        if (!auth.isVillager && !auth.isAdmin) {
            await t.rollback();
            return ResponseService.forbidden(res, "Only Villagers or Admin can update order status");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) {
            await t.rollback();
            return ResponseService.badRequest(res, "Invalid order ID");
        }

        const nextStatus = String(req.body.orderStatus || "").trim().toUpperCase();
        if (!ORDER_STATUSES.includes(nextStatus)) {
            await t.rollback();
            return ResponseService.badRequest(res, "Invalid orderStatus");
        }

        const order = await cropOrderModel.findOne({
            where: { id, is_deleted: false },
            transaction: t,
            lock: t.LOCK.UPDATE,
        });
        if (!order) {
            await t.rollback();
            return ResponseService.notFound(res, "Order not found");
        }
        if (auth.isVillager && order.villagerId !== auth.user.id) {
            await t.rollback();
            return ResponseService.forbidden(res, "You can only update your own orders");
        }

        const allowedNext = ALLOWED_STATUS_TRANSITIONS[order.orderStatus] || [];
        if (!allowedNext.includes(nextStatus)) {
            await t.rollback();
            return ResponseService.badRequest(
                res,
                `Cannot change order status from ${order.orderStatus} to ${nextStatus}`
            );
        }

        const note = req.body.note ? String(req.body.note).trim() : null;
        const trackingNote = req.body.trackingNote ? String(req.body.trackingNote).trim() : order.trackingNote;

        // Restore stock if cancelling an order whose stock was already deducted
        if (nextStatus === "CANCELLED" && order.stockDeducted) {
            const orderItems = await cropOrderItemModel.findAll({
                where: { orderId: order.id },
                transaction: t,
            });
            for (const item of orderItems) {
                const product = await cropProductModel.findByPk(item.productId, {
                    transaction: t,
                    lock: t.LOCK.UPDATE,
                });
                if (product) {
                    const restored = Number(
                        (Number(product.stockQuantity) + Number(item.stockDeductedInProductUnit)).toFixed(3)
                    );
                    await product.update({ stockQuantity: restored }, { transaction: t });
                }
            }
        }

        const history = Array.isArray(order.statusHistory) ? [...order.statusHistory] : [];
        history.push({
            status: nextStatus,
            note: note || `Order updated to ${nextStatus.replace(/_/g, " ").toLowerCase()}`,
            updatedBy: auth.user.fullName || auth.roleName,
            timestamp: new Date().toISOString(),
        });

        const updates = {
            orderStatus: nextStatus,
            statusHistory: history,
            trackingNote,
        };
        if (nextStatus === "DELIVERED") {
            updates.deliveredAt = new Date();
            if (order.paymentMethod === "COD" && order.paymentStatus === "COD_PENDING") {
                updates.paymentStatus = "PAID";
            }
        }
        if (nextStatus === "CANCELLED") {
            updates.cancelledAt = new Date();
            updates.stockDeducted = false;
        }

        await order.update(updates, { transaction: t });
        await t.commit();

        const refreshed = await cropOrderModel.findByPk(order.id, {
            include: [
                { model: customerModel, as: "customer", attributes: ["id", "fullName", "phoneNumber"] },
                { model: cropOrderItemModel, as: "items" },
            ],
        });
        return ResponseService.success(res, "Order status updated successfully", formatOrder(refreshed));
    } catch (err) {
        await t.rollback();
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};
