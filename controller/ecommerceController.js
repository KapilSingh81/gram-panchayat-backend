import crypto, { randomInt, randomUUID } from "crypto";
import jwt from "jsonwebtoken";
import { Op } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import cropProductModel from "../model/cropProductModel.js";
import cropOrderModel, { PAYMENT_METHODS } from "../model/cropOrderModel.js";
import cropOrderItemModel from "../model/cropOrderItemModel.js";
import customerModel from "../model/customerModel.js";
import customerOtpModel from "../model/customerOtpModel.js";
import userModel from "../model/userModel.js";
import villageMasterModel from "../model/villageMasterModel.js";
import gramPanchayatModel from "../model/gramPanchayatModel.js";
import blockModel from "../model/blockModel.js";
import districtModel from "../model/districtModel.js";
import stateModel from "../model/stateModel.js";
import ResponseService from "../utils/httpService.js";
import { paginateModel } from "../utils/paginationService.js";
import { maskPhone } from "../utils/helper.js";
import { normalizeImageArrayToBase64, resolveStoredMediaToBase64 } from "../utils/base64Upload.js";
import {
    CROP_CATEGORIES,
    CROP_UNITS,
    convertUnitQuantity,
} from "../utils/unitConverter.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_REGEX = /^[6-9]\d{9}$/;
const PINCODE_REGEX = /^\d{6}$/;
const OTP_EXPIRY_MINUTES = 5;

const hashOtp = (otp) => crypto.createHash("sha256").update(String(otp)).digest("hex");

const PRODUCT_PUBLIC_INCLUDE = [
    {
        model: userModel,
        as: "villager",
        attributes: ["id", "fullName", "firstName", "lastName", "villagerCode", "villageId"],
    },
    { model: villageMasterModel, as: "village", attributes: ["id", "name", "village_code"] },
    { model: gramPanchayatModel, as: "gramPanchayat", attributes: ["id", "name"] },
    { model: blockModel, as: "block", attributes: ["id", "name"] },
    { model: districtModel, as: "district", attributes: ["id", "name"] },
    { model: stateModel, as: "state", attributes: ["id", "stateName"] },
];

const formatCustomer = (customer) => {
    const plain = customer.get ? customer.get({ plain: true }) : { ...customer };
    return {
        id: plain.id,
        phoneNumber: plain.phoneNumber,
        fullName: plain.fullName,
        email: plain.email,
        addresses: Array.isArray(plain.addresses) ? plain.addresses : [],
        createdAt: plain.createdAt,
    };
};

const formatPublicProduct = (product) => {
    const plain = product.get ? product.get({ plain: true }) : { ...product };
    plain.images = normalizeImageArrayToBase64(plain.images);
    return plain;
};

const formatCustomerOrder = (order) => {
    const plain = order.get ? order.get({ plain: true }) : { ...order };
    if (plain.villager?.phoneNumber) {
        plain.villager = {
            ...plain.villager,
            phoneNumber: maskPhone(plain.villager.phoneNumber),
        };
    }
    if (Array.isArray(plain.items)) {
        plain.items = plain.items.map((item) => ({
            ...item,
            productImage: resolveStoredMediaToBase64(item.productImage),
        }));
    }
    return plain;
};

const generateOrderNumber = () => {
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
        d.getDate()
    ).padStart(2, "0")}`;
    const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
    return `KISAN-${ymd}-${rand}`;
};

/* ------------------------- Public Marketplace APIs ------------------------- */

export const getMarketplaceFilters = async (req, res) => {
    try {
        const products = await cropProductModel.findAll({
            where: { is_deleted: false, isActive: true, stockQuantity: { [Op.gt]: 0 } },
            attributes: ["villageId", "districtId", "cropCategory"],
            include: [
                { model: villageMasterModel, as: "village", attributes: ["id", "name"] },
                { model: districtModel, as: "district", attributes: ["id", "name"] },
            ],
        });

        const villageMap = new Map();
        const districtMap = new Map();
        for (const p of products) {
            if (p.village?.id) villageMap.set(p.village.id, p.village);
            if (p.district?.id) districtMap.set(p.district.id, p.district);
        }

        return ResponseService.success(res, "Marketplace filters fetched", {
            categories: CROP_CATEGORIES,
            units: CROP_UNITS,
            villages: Array.from(villageMap.values()),
            districts: Array.from(districtMap.values()),
        });
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const listMarketplaceProducts = async (req, res) => {
    try {
        const where = {
            is_deleted: false,
            isActive: true,
        };

        if (req.query.inStockOnly !== "false") {
            where.stockQuantity = { [Op.gt]: 0 };
        }
        if (req.query.cropCategory && String(req.query.cropCategory).trim()) {
            const cat = String(req.query.cropCategory).trim().toUpperCase();
            if (!CROP_CATEGORIES.includes(cat)) {
                return ResponseService.badRequest(res, "Invalid cropCategory");
            }
            where.cropCategory = cat;
        }
        if (req.query.isOrganic === "true") {
            where.isOrganic = true;
        }
        if (req.query.villageId && String(req.query.villageId).trim()) {
            const vid = String(req.query.villageId).trim();
            if (!UUID_REGEX.test(vid)) return ResponseService.badRequest(res, "Invalid villageId");
            where.villageId = vid;
        }
        if (req.query.districtId && String(req.query.districtId).trim()) {
            const did = String(req.query.districtId).trim();
            if (!UUID_REGEX.test(did)) return ResponseService.badRequest(res, "Invalid districtId");
            where.districtId = did;
        }
        if (req.query.search && String(req.query.search).trim()) {
            const q = `%${String(req.query.search).trim()}%`;
            where[Op.or] = [
                { cropName: { [Op.iLike]: q } },
                { variety: { [Op.iLike]: q } },
                { description: { [Op.iLike]: q } },
            ];
        }

        let order = [["createdAt", "DESC"]];
        if (req.query.sort === "price_asc") {
            order = [["basePricePerUnit", "ASC"], ["createdAt", "DESC"]];
        } else if (req.query.sort === "price_desc") {
            order = [["basePricePerUnit", "DESC"], ["createdAt", "DESC"]];
        }

        const { items, pagination } = await paginateModel(
            cropProductModel,
            {
                where,
                include: PRODUCT_PUBLIC_INCLUDE,
                order,
            },
            req.query,
            { limit: 24 }
        );

        return ResponseService.success(res, "Marketplace products fetched successfully", {
            items: items.map(formatPublicProduct),
            pagination: { ...pagination, totalPages: pagination.total_pages },
        });
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const getMarketplaceProduct = async (req, res) => {
    try {
        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid product ID");

        const product = await cropProductModel.findOne({
            where: { id, is_deleted: false, isActive: true },
            include: PRODUCT_PUBLIC_INCLUDE,
        });
        if (!product) return ResponseService.notFound(res, "Crop product not found");

        return ResponseService.success(res, "Crop product fetched successfully", formatPublicProduct(product));
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

/* ---------------------- Customer Phone OTP Auth APIs ---------------------- */

export const sendCustomerOtp = async (req, res) => {
    try {
        const phoneNumber = String(req.body.phoneNumber || "").trim();
        if (!PHONE_REGEX.test(phoneNumber)) {
            return ResponseService.badRequest(res, "Please enter a valid 10-digit mobile number");
        }

        // Invalidate previous unverified OTPs for this phone
        await customerOtpModel.update(
            { verified: true },
            { where: { phoneNumber, verified: false } }
        );

        const otp = String(randomInt(100000, 999999));
        const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

        await customerOtpModel.create({
            phoneNumber,
            otpHash: hashOtp(otp),
            expiresAt,
            verified: false,
            attempts: 0,
        });

        const responsePayload = {
            phoneNumber,
            expiresInSeconds: OTP_EXPIRY_MINUTES * 60,
        };
        if (process.env.NODE_ENV !== "production") {
            responsePayload.devOtp = otp;
        }

        return ResponseService.success(
            res,
            "OTP sent to your mobile number",
            responsePayload
        );
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const verifyCustomerOtp = async (req, res) => {
    try {
        const phoneNumber = String(req.body.phoneNumber || "").trim();
        const otp = String(req.body.otp || "").trim();

        if (!PHONE_REGEX.test(phoneNumber)) {
            return ResponseService.badRequest(res, "Invalid 10-digit mobile number");
        }
        if (!/^\d{6}$/.test(otp)) {
            return ResponseService.badRequest(res, "Please enter the 6-digit OTP");
        }

        const otpRecord = await customerOtpModel.findOne({
            where: { phoneNumber, verified: false },
            order: [["createdAt", "DESC"]],
        });
        if (!otpRecord) {
            return ResponseService.badRequest(res, "No active OTP found. Please request a new OTP");
        }
        if (new Date(otpRecord.expiresAt) < new Date()) {
            await otpRecord.update({ verified: true });
            return ResponseService.badRequest(res, "OTP has expired. Please request a new OTP");
        }
        if (otpRecord.attempts >= 5) {
            await otpRecord.update({ verified: true });
            return ResponseService.badRequest(res, "Too many failed attempts. Please request a new OTP");
        }

        if (otpRecord.otpHash !== hashOtp(otp)) {
            await otpRecord.update({ attempts: otpRecord.attempts + 1 });
            return ResponseService.badRequest(res, "Invalid OTP. Please check and try again");
        }

        await otpRecord.update({ verified: true });

        let customer = await customerModel.findOne({
            where: { phoneNumber, is_deleted: false },
        });
        let isNewCustomer = false;
        if (!customer) {
            isNewCustomer = true;
            customer = await customerModel.create({
                phoneNumber,
                fullName: req.body.fullName ? String(req.body.fullName).trim() : null,
                addresses: [],
            });
        }

        const token = jwt.sign(
            { id: customer.id, type: "CUSTOMER", phoneNumber: customer.phoneNumber },
            process.env.JWT_SECRET,
            {
                algorithm: "HS256",
                issuer: "Skylabs",
                audience: "SkylabsKisanBazaar",
                subject: String(customer.id),
                expiresIn: "7d",
            }
        );

        return ResponseService.success(res, "OTP verified successfully", {
            isNewCustomer,
            customer: formatCustomer(customer),
            token,
        });
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

/* ---------------------- Customer Profile & Address APIs ---------------------- */

export const getCustomerProfile = async (req, res) => {
    return ResponseService.success(
        res,
        "Customer profile fetched",
        formatCustomer(req.customer)
    );
};

export const updateCustomerProfile = async (req, res) => {
    try {
        const updates = {};
        if (req.body.fullName !== undefined) {
            updates.fullName = req.body.fullName ? String(req.body.fullName).trim() : null;
        }
        if (req.body.email !== undefined) {
            updates.email = req.body.email ? String(req.body.email).trim().toLowerCase() : null;
        }
        await req.customer.update(updates);
        return ResponseService.success(res, "Profile updated", formatCustomer(req.customer));
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const addCustomerAddress = async (req, res) => {
    try {
        const fullName = String(req.body.fullName || "").trim();
        const phone = String(req.body.phone || req.customer.phoneNumber || "").trim();
        const addressLine1 = String(req.body.addressLine1 || "").trim();
        const addressLine2 = req.body.addressLine2 ? String(req.body.addressLine2).trim() : "";
        const landmark = req.body.landmark ? String(req.body.landmark).trim() : "";
        const villageOrCity = String(req.body.villageOrCity || "").trim();
        const district = String(req.body.district || "").trim();
        const state = String(req.body.state || "").trim();
        const pincode = String(req.body.pincode || "").trim();

        if (!fullName) return ResponseService.badRequest(res, "Recipient full name is required");
        if (!PHONE_REGEX.test(phone)) return ResponseService.badRequest(res, "Valid 10-digit phone is required");
        if (!addressLine1) return ResponseService.badRequest(res, "House / Street address is required");
        if (!villageOrCity) return ResponseService.badRequest(res, "Village / City is required");
        if (!district) return ResponseService.badRequest(res, "District is required");
        if (!state) return ResponseService.badRequest(res, "State is required");
        if (!PINCODE_REGEX.test(pincode)) return ResponseService.badRequest(res, "Valid 6-digit pincode is required");

        const existing = Array.isArray(req.customer.addresses) ? [...req.customer.addresses] : [];
        const isDefault = req.body.isDefault === true || existing.length === 0;
        const normalizedExisting = isDefault
            ? existing.map((a) => ({ ...a, isDefault: false }))
            : existing;

        const newAddress = {
            id: randomUUID(),
            label: req.body.label ? String(req.body.label).trim() : "Home",
            fullName,
            phone,
            addressLine1,
            addressLine2,
            landmark,
            villageOrCity,
            district,
            state,
            pincode,
            isDefault,
        };

        const updates = { addresses: [...normalizedExisting, newAddress] };
        if (!req.customer.fullName) {
            updates.fullName = fullName;
        }
        await req.customer.update(updates);

        return ResponseService.success(
            res,
            "Delivery address saved",
            { address: newAddress, customer: formatCustomer(req.customer) },
            201
        );
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const deleteCustomerAddress = async (req, res) => {
    try {
        const { addressId } = req.params;
        const existing = Array.isArray(req.customer.addresses) ? req.customer.addresses : [];
        const filtered = existing.filter((a) => a.id !== addressId);
        await req.customer.update({ addresses: filtered });
        return ResponseService.success(res, "Address removed", formatCustomer(req.customer));
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

/* ---------------------- Checkout, Payment Gateway & Orders ---------------------- */

const validateShippingAddress = (addr) => {
    if (!addr || typeof addr !== "object") return "Delivery address is required";
    if (!String(addr.fullName || "").trim()) return "Recipient full name is required";
    if (!PHONE_REGEX.test(String(addr.phone || "").trim())) return "Valid 10-digit recipient phone is required";
    if (!String(addr.addressLine1 || "").trim()) return "House / Street address is required";
    if (!String(addr.villageOrCity || "").trim()) return "Village / City is required";
    if (!String(addr.district || "").trim()) return "District is required";
    if (!String(addr.state || "").trim()) return "State is required";
    if (!PINCODE_REGEX.test(String(addr.pincode || "").trim())) return "Valid 6-digit pincode is required";
    return null;
};

export const checkoutAndInitiateOrder = async (req, res) => {
    const t = await dbConnect.transaction();
    try {
        const rawItems = req.body.items;
        if (!Array.isArray(rawItems) || rawItems.length === 0) {
            await t.rollback();
            return ResponseService.badRequest(res, "Your cart is empty");
        }

        const paymentMethod = String(req.body.paymentMethod || "UPI").trim().toUpperCase();
        if (!PAYMENT_METHODS.includes(paymentMethod)) {
            await t.rollback();
            return ResponseService.badRequest(
                res,
                `paymentMethod must be one of ${PAYMENT_METHODS.join(", ")}`
            );
        }

        let shippingAddress = req.body.shippingAddress;
        if (req.body.addressId && !shippingAddress) {
            const saved = (req.customer.addresses || []).find((a) => a.id === req.body.addressId);
            if (!saved) {
                await t.rollback();
                return ResponseService.badRequest(res, "Selected saved address not found");
            }
            shippingAddress = saved;
        }
        const addrErr = validateShippingAddress(shippingAddress);
        if (addrErr) {
            await t.rollback();
            return ResponseService.badRequest(res, addrErr);
        }

        const cleanAddress = {
            fullName: String(shippingAddress.fullName).trim(),
            phone: String(shippingAddress.phone).trim(),
            addressLine1: String(shippingAddress.addressLine1).trim(),
            addressLine2: shippingAddress.addressLine2 ? String(shippingAddress.addressLine2).trim() : "",
            landmark: shippingAddress.landmark ? String(shippingAddress.landmark).trim() : "",
            villageOrCity: String(shippingAddress.villageOrCity).trim(),
            district: String(shippingAddress.district).trim(),
            state: String(shippingAddress.state).trim(),
            pincode: String(shippingAddress.pincode).trim(),
        };

        // Load & lock products referenced by cart items
        const productIds = [...new Set(rawItems.map((i) => i.productId))];
        if (productIds.some((id) => !UUID_REGEX.test(String(id)))) {
            await t.rollback();
            return ResponseService.badRequest(res, "Invalid productId in cart");
        }

        const products = await cropProductModel.findAll({
            where: { id: productIds, is_deleted: false, isActive: true },
            transaction: t,
            lock: t.LOCK.UPDATE,
        });
        const productMap = new Map(products.map((p) => [p.id, p]));

        // Group validated items per farmer (villagerId) and check aggregate stock per product
        const productRequiredStock = new Map();
        const vendorBuckets = new Map();

        for (const reqItem of rawItems) {
            const product = productMap.get(reqItem.productId);
            if (!product) {
                await t.rollback();
                return ResponseService.badRequest(
                    res,
                    "One of the selected crops is no longer available"
                );
            }

            const itemCount = Number(reqItem.quantity);
            if (!Number.isInteger(itemCount) || itemCount < 1) {
                await t.rollback();
                return ResponseService.badRequest(res, `Invalid quantity for ${product.cropName}`);
            }

            const tiers = Array.isArray(product.priceTiers) ? product.priceTiers : [];
            const tier = tiers.find((tr) => tr.id === reqItem.tierId);
            if (!tier) {
                await t.rollback();
                return ResponseService.badRequest(
                    res,
                    `Selected pack option is no longer valid for ${product.cropName}`
                );
            }

            const perPackStock = convertUnitQuantity(tier.quantity, tier.unit, product.stockUnit);
            if (perPackStock === null || perPackStock <= 0) {
                await t.rollback();
                return ResponseService.badRequest(
                    res,
                    `Unit conversion failed for ${product.cropName}`
                );
            }

            const totalNeededInProductUnit = Number((perPackStock * itemCount).toFixed(3));
            const prevNeeded = productRequiredStock.get(product.id) || 0;
            const cumulativeNeeded = Number((prevNeeded + totalNeededInProductUnit).toFixed(3));
            if (cumulativeNeeded > Number(product.stockQuantity)) {
                await t.rollback();
                return ResponseService.badRequest(
                    res,
                    `Insufficient stock for ${product.cropName}. Available: ${product.stockQuantity} ${product.stockUnit}`
                );
            }
            productRequiredStock.set(product.id, cumulativeNeeded);

            const lineTotal = Number((Number(tier.price) * itemCount).toFixed(2));
            const bucket = vendorBuckets.get(product.villagerId) || {
                villagerId: product.villagerId,
                items: [],
                subtotal: 0,
            };
            bucket.items.push({
                product,
                tier,
                itemCount,
                totalNeededInProductUnit,
                lineTotal,
            });
            bucket.subtotal = Number((bucket.subtotal + lineTotal).toFixed(2));
            vendorBuckets.set(product.villagerId, bucket);
        }

        const isCod = paymentMethod === "COD";
        const checkoutGroupId = `CHK-${Date.now()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
        const createdOrders = [];
        let grandTotal = 0;

        for (const bucket of vendorBuckets.values()) {
            const deliveryFee = bucket.subtotal >= 499 ? 0 : 40;
            const totalAmount = Number((bucket.subtotal + deliveryFee).toFixed(2));
            grandTotal = Number((grandTotal + totalAmount).toFixed(2));

            const initialStatus = isCod ? "ORDER_PLACED" : "PAYMENT_PENDING";
            const initialPaymentStatus = isCod ? "COD_PENDING" : "PENDING";
            const statusHistory = [
                {
                    status: initialStatus,
                    note: isCod
                        ? "Order placed with Cash on Delivery"
                        : "Order initiated, awaiting payment gateway confirmation",
                    updatedBy: cleanAddress.fullName,
                    timestamp: new Date().toISOString(),
                },
            ];

            const order = await cropOrderModel.create(
                {
                    orderNumber: generateOrderNumber(),
                    checkoutGroupId,
                    customerId: req.customerId,
                    villagerId: bucket.villagerId,
                    shippingAddress: cleanAddress,
                    paymentMethod,
                    paymentStatus: initialPaymentStatus,
                    paymentReference: isCod ? `COD-${crypto.randomBytes(3).toString("hex").toUpperCase()}` : null,
                    subtotal: bucket.subtotal,
                    deliveryFee,
                    totalAmount,
                    orderStatus: initialStatus,
                    statusHistory,
                    stockDeducted: isCod,
                },
                { transaction: t }
            );

            for (const line of bucket.items) {
                await cropOrderItemModel.create(
                    {
                        orderId: order.id,
                        productId: line.product.id,
                        cropName: line.product.cropName,
                        variety: line.product.variety,
                        productImage: Array.isArray(line.product.images)
                            ? resolveStoredMediaToBase64(line.product.images[0])
                            : null,
                        tierId: line.tier.id,
                        tierLabel: line.tier.label,
                        packQuantity: line.tier.quantity,
                        packUnit: line.tier.unit,
                        stockDeductedInProductUnit: line.totalNeededInProductUnit,
                        productStockUnit: line.product.stockUnit,
                        itemCount: line.itemCount,
                        unitPrice: line.tier.price,
                        lineTotal: line.lineTotal,
                    },
                    { transaction: t }
                );
            }

            createdOrders.push(order);
        }

        // For COD, deduct stock right away
        if (isCod) {
            for (const [productId, qtyNeeded] of productRequiredStock.entries()) {
                const prod = productMap.get(productId);
                const remaining = Math.max(0, Number((Number(prod.stockQuantity) - qtyNeeded).toFixed(3)));
                await prod.update({ stockQuantity: remaining }, { transaction: t });
            }
        }

        if (!req.customer.fullName) {
            await req.customer.update({ fullName: cleanAddress.fullName }, { transaction: t });
        }

        await t.commit();

        const fullOrders = await cropOrderModel.findAll({
            where: { checkoutGroupId },
            include: [
                {
                    model: userModel,
                    as: "villager",
                    attributes: ["id", "fullName", "villagerCode", "phoneNumber"],
                },
                { model: cropOrderItemModel, as: "items" },
            ],
        });

        return ResponseService.success(
            res,
            isCod
                ? "Order placed successfully! Sent to farmer portal."
                : "Checkout initiated. Complete payment to place order.",
            {
                checkoutGroupId,
                requiresPaymentGateway: !isCod,
                paymentMethod,
                totalPayable: grandTotal,
                orders: fullOrders.map(formatCustomerOrder),
            },
            201
        );
    } catch (err) {
        await t.rollback();
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const confirmOrderPayment = async (req, res) => {
    const t = await dbConnect.transaction();
    try {
        const checkoutGroupId = String(req.body.checkoutGroupId || "").trim();
        const action = String(req.body.action || "SUCCESS").trim().toUpperCase();
        if (!checkoutGroupId) {
            await t.rollback();
            return ResponseService.badRequest(res, "checkoutGroupId is required");
        }

        const orders = await cropOrderModel.findAll({
            where: {
                checkoutGroupId,
                customerId: req.customerId,
                is_deleted: false,
            },
            transaction: t,
            lock: t.LOCK.UPDATE,
        });

        if (orders.length === 0) {
            await t.rollback();
            return ResponseService.notFound(res, "Checkout session not found");
        }

        if (action === "FAILED") {
            for (const order of orders) {
                if (order.orderStatus === "PAYMENT_PENDING") {
                    const history = Array.isArray(order.statusHistory) ? [...order.statusHistory] : [];
                    history.push({
                        status: "PAYMENT_PENDING",
                        note: "Payment attempt failed at gateway",
                        updatedBy: "Payment Gateway",
                        timestamp: new Date().toISOString(),
                    });
                    await order.update(
                        { paymentStatus: "FAILED", statusHistory: history },
                        { transaction: t }
                    );
                }
            }
            await t.commit();
            return ResponseService.badRequest(res, "Payment failed. Please retry payment.");
        }

        // Verify and deduct stock across all orders in this checkout batch
        const unDeductedOrderIds = orders.filter((o) => !o.stockDeducted).map((o) => o.id);
        const orderItems =
            unDeductedOrderIds.length > 0
                ? await cropOrderItemModel.findAll({
                      where: { orderId: unDeductedOrderIds },
                      transaction: t,
                  })
                : [];

        const productDeductions = new Map();
        for (const item of orderItems) {
            const prev = productDeductions.get(item.productId) || 0;
            productDeductions.set(
                item.productId,
                Number((prev + Number(item.stockDeductedInProductUnit)).toFixed(3))
            );
        }

        const productIds = Array.from(productDeductions.keys());
        const products =
            productIds.length > 0
                ? await cropProductModel.findAll({
                      where: { id: productIds, is_deleted: false },
                      transaction: t,
                      lock: t.LOCK.UPDATE,
                  })
                : [];
        const productMap = new Map(products.map((p) => [p.id, p]));

        for (const [pid, qtyNeeded] of productDeductions.entries()) {
            const prod = productMap.get(pid);
            if (!prod || Number(prod.stockQuantity) < qtyNeeded) {
                await t.rollback();
                return ResponseService.badRequest(
                    res,
                    `Insufficient stock for ${prod?.cropName || "crop"} during payment confirmation`
                );
            }
        }

        for (const [pid, qtyNeeded] of productDeductions.entries()) {
            const prod = productMap.get(pid);
            const remaining = Math.max(0, Number((Number(prod.stockQuantity) - qtyNeeded).toFixed(3)));
            await prod.update({ stockQuantity: remaining }, { transaction: t });
        }

        const paymentReference = `PAY-${Date.now().toString().slice(-6)}-${crypto
            .randomBytes(3)
            .toString("hex")
            .toUpperCase()}`;

        for (const order of orders) {
            if (order.orderStatus === "PAYMENT_PENDING") {
                const history = Array.isArray(order.statusHistory) ? [...order.statusHistory] : [];
                history.push({
                    status: "ORDER_PLACED",
                    note: `Payment verified (${order.paymentMethod}, Ref: ${paymentReference}). Order sent to farmer.`,
                    updatedBy: "Payment Gateway",
                    timestamp: new Date().toISOString(),
                });
                await order.update(
                    {
                        paymentStatus: "PAID",
                        paymentReference,
                        orderStatus: "ORDER_PLACED",
                        stockDeducted: true,
                        statusHistory: history,
                    },
                    { transaction: t }
                );
            }
        }

        await t.commit();

        const refreshed = await cropOrderModel.findAll({
            where: { checkoutGroupId, customerId: req.customerId },
            include: [
                {
                    model: userModel,
                    as: "villager",
                    attributes: ["id", "fullName", "villagerCode", "phoneNumber"],
                },
                { model: cropOrderItemModel, as: "items" },
            ],
        });

        return ResponseService.success(res, "Payment successful! Order placed with farmer.", {
            checkoutGroupId,
            paymentReference,
            orders: refreshed.map(formatCustomerOrder),
        });
    } catch (err) {
        await t.rollback();
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const listCustomerOrders = async (req, res) => {
    try {
        const { items, pagination } = await paginateModel(
            cropOrderModel,
            {
                where: {
                    customerId: req.customerId,
                    is_deleted: false,
                },
                include: [
                    {
                        model: userModel,
                        as: "villager",
                        attributes: ["id", "fullName", "villagerCode", "phoneNumber"],
                    },
                    { model: cropOrderItemModel, as: "items" },
                ],
                order: [["createdAt", "DESC"]],
            },
            req.query,
            { limit: 20 }
        );

        return ResponseService.success(res, "Customer orders fetched successfully", {
            items: items.map(formatCustomerOrder),
            pagination: { ...pagination, totalPages: pagination.total_pages },
        });
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const getCustomerOrder = async (req, res) => {
    try {
        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid order ID");

        const order = await cropOrderModel.findOne({
            where: { id, customerId: req.customerId, is_deleted: false },
            include: [
                {
                    model: userModel,
                    as: "villager",
                    attributes: ["id", "fullName", "villagerCode", "phoneNumber"],
                },
                { model: cropOrderItemModel, as: "items" },
            ],
        });
        if (!order) return ResponseService.notFound(res, "Order not found");

        return ResponseService.success(res, "Order fetched successfully", formatCustomerOrder(order));
    } catch (err) {
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};

export const cancelCustomerOrder = async (req, res) => {
    const t = await dbConnect.transaction();
    try {
        const { id } = req.params;
        if (!UUID_REGEX.test(id)) {
            await t.rollback();
            return ResponseService.badRequest(res, "Invalid order ID");
        }

        const order = await cropOrderModel.findOne({
            where: { id, customerId: req.customerId, is_deleted: false },
            transaction: t,
            lock: t.LOCK.UPDATE,
        });
        if (!order) {
            await t.rollback();
            return ResponseService.notFound(res, "Order not found");
        }
        if (!["PAYMENT_PENDING", "ORDER_PLACED"].includes(order.orderStatus)) {
            await t.rollback();
            return ResponseService.badRequest(
                res,
                "Order cannot be cancelled after farmer confirmation"
            );
        }

        if (order.stockDeducted) {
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
            status: "CANCELLED",
            note: req.body.reason
                ? `Cancelled by customer: ${String(req.body.reason).trim()}`
                : "Cancelled by customer",
            updatedBy: req.customer.fullName || req.customer.phoneNumber,
            timestamp: new Date().toISOString(),
        });

        await order.update(
            {
                orderStatus: "CANCELLED",
                stockDeducted: false,
                cancelledAt: new Date(),
                statusHistory: history,
            },
            { transaction: t }
        );

        await t.commit();
        const refreshed = await cropOrderModel.findByPk(order.id, {
            include: [
                {
                    model: userModel,
                    as: "villager",
                    attributes: ["id", "fullName", "villagerCode", "phoneNumber"],
                },
                { model: cropOrderItemModel, as: "items" },
            ],
        });
        return ResponseService.success(res, "Order cancelled successfully", formatCustomerOrder(refreshed));
    } catch (err) {
        await t.rollback();
        console.error(err);
        return ResponseService.error(res, err.message);
    }
};
