// controller/userController.js
import bcrypt from "bcrypt";
import { Op, fn, col, where as sqlWhere } from "sequelize";
import userModel, { SPOC_TYPES, GENDERS } from "../model/userModel.js";
import { roleModel } from "../model/roleModel.js";
import stateModel from "../model/stateModel.js";
import districtModel from "../model/districtModel.js";
import subDistrictModel from "../model/subDistrictModel.js";
import blockModel from "../model/blockModel.js";
import gramPanchayatModel from "../model/gramPanchayatModel.js";
import villageMasterModel from "../model/villageMasterModel.js";
import ResponseService from "../utils/httpService.js";
import { maskPhone, maskAadhar, maskUserSensitiveFields, hashPii } from "../utils/helper.js";
import { requireAuthContext } from "../utils/authContext.js";
import {
    PROFILE_UPLOAD_DIR,
    VILLAGER_UPLOAD_DIR,
    IMAGE_EXTS,
    DOCUMENT_EXTS,
    isBase64DataUri,
    saveBase64File,
    removeStoredFile,
    cleanupSavedFiles,
} from "../utils/base64Upload.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\d{10}$/;
const AADHAR_REGEX = /^\d{12}$/;
const MIN_PASSWORD_LENGTH = 8;

// route key -> role name stored in role_master (matched case-insensitively)
export const ROLE_NAMES = {
    admin: "Admin",
    spoc: "SPOC",
    stakeholder: "Stakeholder",
    villager: "Villager",
};
const isRoleKey = (key) => Object.keys(ROLE_NAMES).includes(key);

/* ------------------------------ helpers ------------------------------ */

const lowerEq = (column, value) => sqlWhere(fn("lower", col(column)), String(value).toLowerCase());
const isBlank = (v) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");
const parseBool = (v, fallback) => (isBlank(v) ? fallback : v === true || v === "true");

// body value (trimmed) -> else current value -> else null. Omitted keeps current, "" clears.
const pickText = (body, key, current) => {
    if (body[key] === undefined) return current?.[key] ?? null;
    return isBlank(body[key]) ? null : String(body[key]).trim();
};
const pickRaw = (body, key, current) => (body[key] === undefined ? current?.[key] : body[key]);

const omitPassword = (user) => {
    const { password, aadharHash, ...rest } = user.get({ plain: true });
    return maskUserSensitiveFields(rest);
};

const resolveBase64Asset = (
    rawValue,
    { currentValue, targetDir, allowedExts, fieldName, createdFiles, allowRemove = false, removeFlag = false }
) => {
    if (allowRemove && removeFlag) return { value: null };
    if (rawValue === undefined || rawValue === null || (typeof rawValue === "string" && rawValue.trim() === "")) {
        return { value: currentValue ?? null };
    }
    if (typeof rawValue === "string") {
        const trimmed = rawValue.trim();
        if (currentValue && trimmed === currentValue) {
            return { value: currentValue };
        }
        if (isBase64DataUri(trimmed)) {
            const saved = saveBase64File(trimmed, { targetDir, allowedExts, fieldName });
            if (saved.error) return { error: saved.error };
            createdFiles.push(saved.storedPath);
            return { value: saved.storedPath };
        }
        if (trimmed.startsWith("/uploads/")) {
            return { value: trimmed };
        }
    }
    return { error: `${fieldName} must be a valid Base64 data URI` };
};

const resolvePhotoValue = (body, current, targetDir, createdFiles) => {
    const rawPhoto = body?.photograph !== undefined ? body.photograph : body?.profileImage;
    const removeFlag = parseBool(body?.removePhotograph, false);
    return resolveBase64Asset(rawPhoto, {
        currentValue: current?.photograph ?? null,
        targetDir,
        allowedExts: IMAGE_EXTS,
        fieldName: "photograph",
        createdFiles,
        allowRemove: true,
        removeFlag,
    });
};
const parseUuidList = (raw) => {
    if (Array.isArray(raw)) return raw;
    if (typeof raw !== "string") return raw;
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
        try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) return parsed;
        } catch {
            return null;
        }
    }
    return trimmed.split(",").map((s) => s.trim()).filter(Boolean);
};

const sendFailure = (res, result) =>
    result.notFound
        ? ResponseService.notFound(res, result.notFound)
        : ResponseService.badRequest(res, result.error);

const getRole = (roleKey) =>
    roleModel.findOne({
        where: { [Op.and]: [lowerEq("name", ROLE_NAMES[roleKey]), { is_deleted: false }] },
    });

const requireFields = (body, current, labels) => {
    const values = {};
    for (const [key, label] of Object.entries(labels)) {
        const value = pickText(body, key, current);
        if (!value) return { error: `${label} is required` };
        values[key] = value;
    }
    return { values };
};

/* ----------------------- location (state -> village) ----------------------- */

const LEVELS = [
    { key: "villageId", model: villageMasterModel, parent: "gramPanchayatId", softDelete: true, label: "Village" },
    { key: "gramPanchayatId", model: gramPanchayatModel, parent: "blockId", softDelete: true, label: "Gram panchayat" },
    { key: "blockId", model: blockModel, parent: "subDistrictId", label: "Block" },
    { key: "subDistrictId", model: subDistrictModel, parent: "districtId", label: "Sub-district" },
    { key: "districtId", model: districtModel, parent: "stateId", label: "District" },
    { key: "stateId", model: stateModel, parent: null, label: "State" },
];

// Validates every provided level and walks up to fill/verify its parents.
const resolveLocation = async (input) => {
    const ids = {};
    const records = {};
    let expected = null;

    for (const level of LEVELS) {
        let id = input[level.key] || null;
        if (expected && expected.key === level.key && expected.value) {
            if (id && id !== expected.value) {
                return { error: `${level.label} does not match the selected location` };
            }
            id = expected.value;
        }
        if (!id) {
            ids[level.key] = null;
            if (!expected || expected.key === level.key) {
                expected = null;
            }
            continue;
        }
        if (!UUID_REGEX.test(id)) return { error: `Invalid ${level.key}` };

        const record = await level.model.findOne({
            where: { id, ...(level.softDelete && { is_deleted: false }) },
        });
        if (!record) return { notFound: `${level.label} not found` };

        ids[level.key] = id;
        records[level.key] = record;

        if (level.key === "villageId") {
            if (record.gramPanchayatId) {
                expected = { key: "gramPanchayatId", value: record.gramPanchayatId };
            } else {
                if (input.gramPanchayatId) {
                    return { error: "Gram panchayat does not match the selected location" };
                }
                expected = { key: "blockId", value: record.blockId };
            }
        } else {
            expected = level.parent ? { key: level.parent, value: record[level.parent] } : null;
        }
    }
    return { ids, records };
};

const locationInput = (body, current, keys) =>
    Object.fromEntries(keys.map((key) => [key, pickRaw(body, key, current)]));

/* ------------------------- account (common fields) ------------------------- */

const buildAccount = (body, current, opts) => {
    const { emailRequired, usernameRequired, defaultPasswordFromPhone = false, confirmRequired = true } = opts;

    const rawPhone = typeof body.phoneNumber === "string" ? body.phoneNumber.trim() : body.phoneNumber;
    const phoneNumber = current && rawPhone === maskPhone(current.phoneNumber)
        ? current.phoneNumber
        : pickText(body, "phoneNumber", current);
    if (!phoneNumber || !PHONE_REGEX.test(phoneNumber)) return { error: "Phone number must be 10 digits" };

    const email = pickText(body, "email", current);
    if (!email && emailRequired) return { error: "Email is required" };
    if (email && !EMAIL_REGEX.test(email)) return { error: "Invalid email" };

    const username = pickText(body, "username", current);
    if (!username && usernameRequired) return { error: "Username is required" };

    const values = { phoneNumber, email: email ? email.toLowerCase() : null, username };

    if (!isBlank(body.password)) {
        const password = String(body.password);
        if (password.length < MIN_PASSWORD_LENGTH) {
            return { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` };
        }
        if (confirmRequired && password !== body.confirmPassword) {
            return { error: "Password and confirm password do not match" };
        }
        values.password = password;
    } else if (!current) {
        if (!defaultPasswordFromPhone) return { error: "Password is required" };
        values.password = phoneNumber;
    }
    return { values };
};

/* --------------------------- role payload builders --------------------------- */
// Each returns { error | notFound } or { values, records?, manualCode? }

const buildAdmin = async (body, current, createdFiles) => {
    const account = buildAccount(body, current, { emailRequired: true, usernameRequired: false });
    if (account.error) return account;
    const named = requireFields(body, current, { fullName: "Full name" });
    if (named.error) return named;
    const photo = resolvePhotoValue(body, current, PROFILE_UPLOAD_DIR, createdFiles);
    if (photo.error) return photo;
    return {
        values: {
            ...named.values,
            ...account.values,
            organization: pickText(body, "organization", current),
            designation: pickText(body, "designation", current),
            photograph: photo.value,
        },
    };
};

const buildSpoc = async (body, current, createdFiles) => {
    const account = buildAccount(body, current, { emailRequired: true, usernameRequired: true });
    if (account.error) return account;
    const named = requireFields(body, current, { fullName: "Full name" });
    if (named.error) return named;

    const spocType = pickRaw(body, "spocType", current);
    if (!SPOC_TYPES.includes(spocType)) return { error: `spocType must be one of ${SPOC_TYPES.join(", ")}` };

    const loc = await resolveLocation(
        locationInput(body, current, ["stateId", "districtId", "subDistrictId", "blockId", "gramPanchayatId"])
    );
    if (!loc.ids) return loc;
    if (!loc.ids.blockId && !loc.ids.gramPanchayatId) {
        return { error: "Block id or gram panchayat id is required" };
    }

    const rawVillagesInput =
        body.villageIds !== undefined
            ? body.villageIds
            : body["villageIds[]"] !== undefined
                ? body["villageIds[]"]
                : current?.villageIds;
    const rawVillages = parseUuidList(rawVillagesInput);
    if (!Array.isArray(rawVillages) || rawVillages.length === 0) return { error: "Select at least one village" };
    if (rawVillages.some((id) => typeof id !== "string" || !UUID_REGEX.test(id))) {
        return { error: "villageIds must be an array of valid village ids" };
    }
    const villageIds = [...new Set(rawVillages)];
    if (spocType === "SINGLE" && villageIds.length !== 1) {
        return { error: "Single village SPOC must have exactly one village" };
    }
    const count = await villageMasterModel.count({
        where: loc.ids.gramPanchayatId
            ? { id: villageIds, gramPanchayatId: loc.ids.gramPanchayatId, is_deleted: false }
            : {
                  id: villageIds,
                  is_deleted: false,
                  [Op.or]: [{ blockId: loc.ids.blockId }, { "$gramPanchayat.blockId$": loc.ids.blockId }],
              },
        include: loc.ids.gramPanchayatId
            ? []
            : [{ model: gramPanchayatModel, as: "gramPanchayat", attributes: [], required: false }],
    });
    if (count !== villageIds.length) {
        return {
            error: loc.ids.gramPanchayatId
                ? "One or more villages are invalid or do not belong to the selected gram panchayat"
                : "One or more villages are invalid or do not belong to the selected block",
        };
    }

    const photo = resolvePhotoValue(body, current, PROFILE_UPLOAD_DIR, createdFiles);
    if (photo.error) return photo;

    return {
        values: {
            ...named.values,
            ...account.values,
            spocType,
            stateId: loc.ids.stateId,
            districtId: loc.ids.districtId,
            subDistrictId: loc.ids.subDistrictId,
            blockId: loc.ids.blockId,
            gramPanchayatId: loc.ids.gramPanchayatId,
            villageIds,
            photograph: photo.value,
        },
    };
};

const buildStakeholder = async (body, current, createdFiles) => {
    const account = buildAccount(body, current, { emailRequired: true, usernameRequired: true });
    if (account.error) return account;
    const required = requireFields(body, current, {
        fullName: "Full name",
        organization: "Organization",
        designation: "Designation",
    });
    if (required.error) return required;

    // Area of interest: state and district are optional
    const loc = await resolveLocation(locationInput(body, current, ["stateId", "districtId"]));
    if (!loc.ids) return loc;

    const photo = resolvePhotoValue(body, current, PROFILE_UPLOAD_DIR, createdFiles);
    if (photo.error) return photo;

    return {
        values: {
            ...required.values,
            ...account.values,
            stateId: loc.ids.stateId,
            districtId: loc.ids.districtId,
            photograph: photo.value,
        },
    };
};

const calcAge = (dob) => {
    const today = new Date();
    let age = today.getUTCFullYear() - dob.getUTCFullYear();
    const m = today.getUTCMonth() - dob.getUTCMonth();
    if (m < 0 || (m === 0 && today.getUTCDate() < dob.getUTCDate())) age--;
    return age;
};

const buildVillager = async (body, current, createdFiles) => {
    const normalizedBody = current && typeof body.aadharNumber === "string" &&
        body.aadharNumber.trim() === maskAadhar(current.aadharNumber)
        ? { ...body, aadharNumber: current.aadharNumber }
        : body;

    const account = buildAccount(normalizedBody, current, {
        emailRequired: false,
        usernameRequired: false,
        defaultPasswordFromPhone: true,
        confirmRequired: false,
    });
    if (account.error) return account;

    const required = requireFields(normalizedBody, current, {
        firstName: "First name",
        lastName: "Last name",
        fatherHusbandName: "Father/Husband name",
        category: "Category",
        aadharNumber: "Aadhar number",
    });
    if (required.error) return required;
    if (!AADHAR_REGEX.test(required.values.aadharNumber)) return { error: "Aadhar number must be 12 digits" };

    const gender = String(pickRaw(body, "gender", current) ?? "").toUpperCase();
    if (!GENDERS.includes(gender)) return { error: `Gender must be one of ${GENDERS.join(", ")}` };

    // Date of birth (calculates age) or manual age
    const dobText = pickText(body, "dateOfBirth", current);
    let dateOfBirth = null;
    let age = null;
    if (dobText) {
        const dob = new Date(`${dobText}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dobText) || Number.isNaN(dob.getTime()) || dob.toISOString().slice(0, 10) !== dobText) {
            return { error: "Date of birth must be a valid YYYY-MM-DD date" };
        }
        if (dob > new Date()) return { error: "Date of birth cannot be in the future" };
        dateOfBirth = dobText;
        age = calcAge(dob);
    } else {
        const rawAge = pickRaw(body, "age", current);
        if (!isBlank(rawAge)) {
            age = Number(rawAge);
            if (!Number.isInteger(age) || age < 0 || age > 130) return { error: "Age must be a whole number between 0 and 130" };
        }
    }

    // Location is required (gramPanchayatId is optional for block-wise villages)
    const loc = await resolveLocation(
        locationInput(body, current, ["stateId", "districtId", "subDistrictId", "blockId", "gramPanchayatId", "villageId"])
    );
    if (!loc.ids) return loc;
    if (["stateId", "districtId", "subDistrictId", "blockId", "villageId"].some((k) => !loc.ids[k])) {
        return { error: "State, district, sub-district, block and village are required" };
    }

    // Villager ID format
    const idFormat = String(body.villagerIdFormat || "AUTO").toUpperCase();
    if (!["AUTO", "MANUAL"].includes(idFormat)) return { error: "villagerIdFormat must be AUTO or MANUAL" };
    let manualCode = null;
    if (idFormat === "MANUAL") {
        manualCode = pickText(body, "villagerCode", null);
        if (!manualCode) return { error: "Villager ID is required for manual format" };
    }

    // Base64 photo & document files
    const photo = resolvePhotoValue(body, current, VILLAGER_UPLOAD_DIR, createdFiles);
    if (photo.error) return photo;
    const doc = resolveBase64Asset(body?.documentFile, {
        currentValue: current?.documentFile ?? null,
        targetDir: VILLAGER_UPLOAD_DIR,
        allowedExts: DOCUMENT_EXTS,
        fieldName: "documentFile",
        createdFiles,
    });
    if (doc.error) return doc;
    const photograph = photo.value;
    const documentFile = doc.value;
    const documentType = pickText(body, "documentType", current);
    if (documentFile && !documentType) return { error: "Document type is required when a document is uploaded" };

    return {
        records: loc.records,
        manualCode,
        values: {
            ...required.values,
            ...account.values,
            fullName: `${required.values.firstName} ${required.values.lastName}`,
            gender,
            dateOfBirth,
            age,
            religion: pickText(body, "religion", current),
            caste: pickText(body, "caste", current),
            voterId: pickText(body, "voterId", current),
            address: pickText(body, "address", current),
            khasraNumber: pickText(body, "khasraNumber", current),
            documentType,
            photograph,
            documentFile,
            ...loc.ids,
        },
    };
};

const buildCustomRoleUser = async (body, current, createdFiles) => {
    const account = buildAccount(body, current, { emailRequired: true, usernameRequired: false });
    if (account.error) return account;
    const named = requireFields(body, current, { fullName: "Full name" });
    if (named.error) return named;

    const loc = await resolveLocation(
        locationInput(body, current, ["stateId", "districtId", "subDistrictId", "blockId", "gramPanchayatId", "villageId"])
    );
    if (!loc.ids) return loc;

    const photo = resolvePhotoValue(body, current, PROFILE_UPLOAD_DIR, createdFiles);
    if (photo.error) return photo;

    return {
        values: {
            ...named.values,
            ...account.values,
            organization: pickText(body, "organization", current),
            designation: pickText(body, "designation", current),
            address: pickText(body, "address", current),
            photograph: photo.value,
            ...loc.ids,
        },
    };
};

const BUILDERS = {
    admin: buildAdmin,
    spoc: buildSpoc,
    stakeholder: buildStakeholder,
    villager: buildVillager,
};

/* ------------------------- duplicates & villager ID ------------------------- */

const findDuplicate = async (values, excludeId) => {
    const base = { is_deleted: false, ...(excludeId && { id: { [Op.ne]: excludeId } }) };
    const tests = [
        values.email && [lowerEq("email", values.email), "Email already exist"],
        values.username && [lowerEq("username", values.username), "Username already exist"],
        values.aadharNumber && [{ aadharHash: hashPii(values.aadharNumber) }, "Aadhar number already exist"],
        values.villagerCode && [{ villagerCode: values.villagerCode }, "Villager ID already exist"],
    ].filter(Boolean);

    for (const [condition, message] of tests) {
        const found = await userModel.findOne({ where: { [Op.and]: [condition, base] }, attributes: ["id"] });
        if (found) return message;
    }
    return null;
};

// 1-based position of a record among its siblings, by creation order
const position = (model, record, parentField) => {
    const created = record.getDataValue("createdAt");
    return model.count({
        where: {
            ...(parentField && { [parentField]: record[parentField] }),
            [Op.or]: [
                { createdAt: { [Op.lt]: created } },
                { createdAt: created, id: { [Op.lte]: record.id } },
            ],
        },
    });
};

// S{state}D{district}SD{subDistrict}B{block}G{gram panchayat}V{village}-{serial}, e.g. S1D1SD1B1G1V1-0001
const generateVillagerCode = async (records) => {
    const [s, d, sd, b, g, v] = await Promise.all([
        position(stateModel, records.stateId, null),
        position(districtModel, records.districtId, "stateId"),
        position(subDistrictModel, records.subDistrictId, "districtId"),
        position(blockModel, records.blockId, "subDistrictId"),
        records.gramPanchayatId
            ? position(gramPanchayatModel, records.gramPanchayatId, "blockId")
            : Promise.resolve(0),
        records.gramPanchayatId
            ? position(villageMasterModel, records.villageId, "gramPanchayatId")
            : position(villageMasterModel, records.villageId, "blockId"),
    ]);
    // Counts soft-deleted villagers too, so a code is never reused
    const serial = (await userModel.count({
        where: { villageId: records.villageId.id, villagerCode: { [Op.ne]: null } },
    })) + 1;
    return `S${s}D${d}SD${sd}B${b}G${g}V${v}-${String(serial).padStart(4, "0")}`;
};

/* --------------------------------- reads --------------------------------- */

const READ_INCLUDE = [
    { model: roleModel, as: "role", attributes: ["id", "name"] },
    { model: stateModel, as: "state" },
    { model: districtModel, as: "district" },
    { model: subDistrictModel, as: "subDistrict" },
    { model: blockModel, as: "block" },
    { model: gramPanchayatModel, as: "gramPanchayat", attributes: ["id", "name"] },
    { model: villageMasterModel, as: "village", attributes: ["id", "name"] },
];

// Adds `villages: [{id, name}]` to SPOC rows
const attachVillages = async (users) => {
    const plain = users.map((u) => u.get({ plain: true }));
    const allIds = [...new Set(plain.flatMap((u) => u.villageIds || []))];
    const villages = allIds.length
        ? await villageMasterModel.findAll({ where: { id: allIds, is_deleted: false }, attributes: ["id", "name"] })
        : [];
    const byId = new Map(villages.map((v) => [v.id, { id: v.id, name: v.name }]));
    return plain.map((u) => {
        const withVillages = (u.villageIds || []).length
            ? { ...u, villages: u.villageIds.map((id) => byId.get(id)).filter(Boolean) }
            : u;
        return maskUserSensitiveFields(withVillages);
    });
};

export const listUsers = async (req, res) => {
    try {
        const auth = req.userId ? await requireAuthContext(req, res) : null;
        if (req.userId && !auth) return;

        const where = { is_deleted: false };

        let roleKey = req.query.role ? String(req.query.role).toLowerCase() : null;
        if (roleKey && !isRoleKey(roleKey)) {
            return ResponseService.badRequest(res, "Invalid role");
        }

        if (auth?.isSpoc) {
            if (roleKey && roleKey !== "villager") {
                return ResponseService.forbidden(res, "SPOC can only view villagers");
            }
            roleKey = "villager";
            if (auth.spocVillageIds.length === 0) {
                return ResponseService.success(res, "Success", []);
            }
        }

        if (roleKey) {
            const role = await getRole(roleKey);
            if (!role) return ResponseService.notFound(res, `${ROLE_NAMES[roleKey]} role not found`);
            where.roleId = role.id;
        } else if (req.query.roleId) {
            if (!UUID_REGEX.test(req.query.roleId)) return ResponseService.badRequest(res, "Invalid roleId");
            if (auth?.isSpoc) return ResponseService.forbidden(res, "SPOC can only view villagers");
            where.roleId = req.query.roleId;
        }

        for (const key of ["stateId", "districtId", "subDistrictId", "blockId", "gramPanchayatId"]) {
            if (req.query[key]) {
                if (!UUID_REGEX.test(req.query[key])) return ResponseService.badRequest(res, `Invalid ${key}`);
                where[key] = req.query[key];
            }
        }

        if (req.query.villageId) {
            const { villageId } = req.query;
            if (!UUID_REGEX.test(villageId)) return ResponseService.badRequest(res, "Invalid villageId");
            if (auth?.isSpoc && !auth.spocVillageIds.includes(villageId)) {
                return ResponseService.forbidden(res, "You do not have access to this village");
            }
            const asSpoc = { villageIds: { [Op.contains]: [villageId] } };
            const asVillager = { villageId };
            if (roleKey === "spoc") Object.assign(where, asSpoc);
            else if (roleKey) Object.assign(where, asVillager);
            else where[Op.or] = [asSpoc, asVillager];
        } else if (auth?.isSpoc) {
            where.villageId = { [Op.in]: auth.spocVillageIds };
        }

        if (req.query.spocType) {
            if (!SPOC_TYPES.includes(req.query.spocType)) return ResponseService.badRequest(res, "Invalid spoc type");
            where.spocType = req.query.spocType;
        }

        if (req.query.status !== undefined && req.query.status !== "") {
            if (req.query.status !== "true" && req.query.status !== "false") {
                return ResponseService.badRequest(res, "Invalid status filter");
            }
            where.status = req.query.status === "true";
        }

        if (req.query.search && String(req.query.search).trim()) {
            const q = `%${String(req.query.search).trim()}%`;
            const searchCond = {
                [Op.or]: [
                    { fullName: { [Op.iLike]: q } },
                    { firstName: { [Op.iLike]: q } },
                    { lastName: { [Op.iLike]: q } },
                    { villagerCode: { [Op.iLike]: q } },
                    { voterId: { [Op.iLike]: q } },
                ],
            };
            where[Op.and] = [...(where[Op.and] || []), searchCond];
        }

        const users = await userModel.findAll({ where, include: READ_INCLUDE, order: [["createdAt", "DESC"], ["fullName", "ASC"]] });
        return ResponseService.success(res, "Success", await attachVillages(users));
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const getUserByRole = async (req, res) => {
    try {
        const auth = req.userId ? await requireAuthContext(req, res) : null;
        if (req.userId && !auth) return;

        const roleKey = String(req.params.role || "").toLowerCase();
        if (!isRoleKey(roleKey)) return ResponseService.badRequest(res, "Invalid role");
        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid user id");

        if (auth?.isSpoc && roleKey !== "villager" && !(roleKey === "spoc" && id === auth.user.id)) {
            return ResponseService.forbidden(res, "SPOC can only view villagers in assigned villages");
        }

        const role = await getRole(roleKey);
        if (!role) return ResponseService.notFound(res, `${ROLE_NAMES[roleKey]} role not found`);

        const user = await userModel.findOne({
            where: { id, roleId: role.id, is_deleted: false },
            include: READ_INCLUDE,
        });
        if (!user) return ResponseService.notFound(res, `${ROLE_NAMES[roleKey]} not found`);

        if (auth?.isSpoc && roleKey === "villager" && !auth.spocVillageIds.includes(user.villageId)) {
            return ResponseService.forbidden(res, "You do not have access to this villager");
        }

        const data = roleKey === "spoc"
            ? (await attachVillages([user]))[0]
            : maskUserSensitiveFields(user.get({ plain: true }));
        return ResponseService.success(res, "Success", data);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

/* --------------------------------- writes --------------------------------- */

export const createUserByRole = (roleKey) => async (req, res) => {
    let saved = false;
    const createdFiles = [];
    try {
        const auth = req.userId ? await requireAuthContext(req, res) : null;
        if (req.userId && !auth) return;

        if (auth) {
            if (auth.isSpoc && roleKey !== "villager") {
                return ResponseService.forbidden(res, "SPOC can only create villagers");
            }
            if (!auth.isAdmin && !auth.isSpoc) {
                return ResponseService.forbidden(res, "You do not have permission to create users");
            }
        }

        const role = await getRole(roleKey);
        if (!role) return ResponseService.notFound(res, `${ROLE_NAMES[roleKey]} role not found`);

        let requestBody = req.body;
        if (auth?.isSpoc && roleKey === "villager") {
            if (auth.spocVillageIds.length === 0) {
                return ResponseService.forbidden(res, "No villages are assigned to your SPOC account");
            }
            if (!requestBody.villageId && auth.spocVillageIds.length === 1) {
                requestBody = { ...requestBody, villageId: auth.spocVillageIds[0] };
            } else if (requestBody.villageId && !auth.spocVillageIds.includes(requestBody.villageId)) {
                return ResponseService.forbidden(res, "You can only add villagers in your assigned villages");
            }
        }

        const built = await BUILDERS[roleKey](requestBody, null, createdFiles);
        if (!built.values) return sendFailure(res, built);

        if (auth?.isSpoc && roleKey === "villager" && !auth.spocVillageIds.includes(built.values.villageId)) {
            return ResponseService.forbidden(res, "You can only add villagers in your assigned villages");
        }

        const values = { ...built.values };
        if (built.manualCode) values.villagerCode = built.manualCode;

        const duplicate = await findDuplicate(values);
        if (duplicate) return ResponseService.badRequest(res, duplicate);

        const autoCode = roleKey === "villager" && !built.manualCode;
        let user;
        for (let attempt = 0; attempt < 3; attempt++) {
            if (autoCode) values.villagerCode = await generateVillagerCode(built.records);
            try {
                user = await userModel.create({
                    ...values,
                    roleId: role.id,
                    status: parseBool(req.body.status, true),
                });
                break;
            } catch (err) {
                const retry = autoCode && err.name === "SequelizeUniqueConstraintError" && attempt < 2;
                if (!retry) throw err;
            }
        }

        saved = true;
        return ResponseService.created(res, omitPassword(user), `${ROLE_NAMES[roleKey]} created successfully`);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    } finally {
        if (!saved) cleanupSavedFiles(createdFiles);
    }
};

export const updateUserByRole = (roleKey) => async (req, res) => {
    let saved = false;
    const createdFiles = [];
    try {
        const auth = req.userId ? await requireAuthContext(req, res) : null;
        if (req.userId && !auth) return;

        if (auth) {
            if (auth.isSpoc && roleKey !== "villager") {
                return ResponseService.forbidden(res, "SPOC can only update villagers");
            }
            if (!auth.isAdmin && !auth.isSpoc) {
                return ResponseService.forbidden(res, "You do not have permission to update users");
            }
        }

        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, "User id is required");
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid user id");

        const role = await getRole(roleKey);
        if (!role) return ResponseService.notFound(res, `${ROLE_NAMES[roleKey]} role not found`);

        const user = await userModel.findOne({ where: { id, roleId: role.id, is_deleted: false } });
        if (!user) return ResponseService.notFound(res, `${ROLE_NAMES[roleKey]} not found`);

        if (auth?.isSpoc && !auth.spocVillageIds.includes(user.villageId)) {
            return ResponseService.forbidden(res, "You can only update villagers in your assigned villages");
        }

        const current = user.get({ plain: true });
        const built = await BUILDERS[roleKey](req.body, current, createdFiles);
        if (!built.values) return sendFailure(res, built);

        if (auth?.isSpoc && !auth.spocVillageIds.includes(built.values.villageId)) {
            return ResponseService.forbidden(res, "You cannot move a villager outside your assigned villages");
        }

        const values = { ...built.values };
        if (built.manualCode) values.villagerCode = built.manualCode;

        const duplicate = await findDuplicate(values, id);
        if (duplicate) return ResponseService.badRequest(res, duplicate);

        await user.update({ ...values, status: parseBool(req.body.status, user.status) });
        saved = true;

        // Drop files that were replaced by new uploads
        if (current.photograph && current.photograph !== values.photograph) removeStoredFile(current.photograph);
        if (roleKey === "villager" && current.documentFile && current.documentFile !== values.documentFile) {
            removeStoredFile(current.documentFile);
        }
        return ResponseService.success(res, `${ROLE_NAMES[roleKey]} updated successfully`, omitPassword(user));
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    } finally {
        if (!saved) cleanupSavedFiles(createdFiles);
    }
};

export const deleteUserByRole = async (req, res) => {
    try {
        const auth = req.userId ? await requireAuthContext(req, res) : null;
        if (req.userId && !auth) return;

        const roleKey = String(req.params.role || "").toLowerCase();
        if (!isRoleKey(roleKey)) return ResponseService.badRequest(res, "Invalid role");

        if (auth) {
            if (auth.isSpoc && roleKey !== "villager") {
                return ResponseService.forbidden(res, "SPOC can only delete villagers");
            }
            if (!auth.isAdmin && !auth.isSpoc) {
                return ResponseService.forbidden(res, "You do not have permission to delete users");
            }
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid user id");

        const role = await getRole(roleKey);
        if (!role) return ResponseService.notFound(res, `${ROLE_NAMES[roleKey]} role not found`);

        const user = await userModel.findOne({ where: { id, roleId: role.id, is_deleted: false } });
        if (!user) return ResponseService.notFound(res, `${ROLE_NAMES[roleKey]} not found`);

        if (auth?.isSpoc && !auth.spocVillageIds.includes(user.villageId)) {
            return ResponseService.forbidden(res, "You can only delete villagers in your assigned villages");
        }

        await user.update({ is_deleted: true });
        return ResponseService.success(res, `${ROLE_NAMES[roleKey]} deleted successfully`);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const createAdmin = createUserByRole("admin");
export const createSpoc = createUserByRole("spoc");
export const createStakeholder = createUserByRole("stakeholder");
export const createVillager = createUserByRole("villager");

export const updateAdmin = updateUserByRole("admin");
export const updateSpoc = updateUserByRole("spoc");
export const updateStakeholder = updateUserByRole("stakeholder");
export const updateVillager = updateUserByRole("villager");

/* ---------------------- Generic Any-Role User Management ---------------------- */

const resolveRoleRecord = async (body) => {
    if (body.roleId) {
        if (!UUID_REGEX.test(String(body.roleId))) return { error: "Invalid roleId" };
        const role = await roleModel.findOne({ where: { id: body.roleId, is_deleted: false } });
        if (!role) return { notFound: "Role not found" };
        return { role };
    }
    if (body.role) {
        const raw = String(body.role).trim();
        const role = await roleModel.findOne({
            where: { [Op.and]: [lowerEq("name", raw), { is_deleted: false }] },
        });
        if (!role) return { notFound: `Role '${raw}' not found` };
        return { role };
    }
    return { error: "roleId or role is required" };
};

const hydrateUserResponse = async (userId) => {
    const full = await userModel.findOne({
        where: { id: userId, is_deleted: false },
        include: READ_INCLUDE,
    });
    if (!full) return null;
    return (await attachVillages([full]))[0];
};

export const createAnyUser = async (req, res) => {
    let saved = false;
    const createdFiles = [];
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Admin can create users across roles");
        }

        const roleResult = await resolveRoleRecord(req.body);
        if (!roleResult.role) return sendFailure(res, roleResult);

        const role = roleResult.role;
        const roleKey = String(role.name || "").trim().toLowerCase();
        const builder = BUILDERS[roleKey] || buildCustomRoleUser;

        const built = await builder(req.body, null, createdFiles);
        if (!built.values) return sendFailure(res, built);

        const values = { ...built.values };
        if (built.manualCode) values.villagerCode = built.manualCode;

        const duplicate = await findDuplicate(values);
        if (duplicate) return ResponseService.badRequest(res, duplicate);

        const autoCode = roleKey === "villager" && !built.manualCode;
        let user;
        for (let attempt = 0; attempt < 3; attempt++) {
            if (autoCode) values.villagerCode = await generateVillagerCode(built.records);
            try {
                user = await userModel.create({
                    ...values,
                    roleId: role.id,
                    status: parseBool(req.body.status, true),
                });
                break;
            } catch (err) {
                const retry = autoCode && err.name === "SequelizeUniqueConstraintError" && attempt < 2;
                if (!retry) throw err;
            }
        }

        saved = true;
        const hydrated = await hydrateUserResponse(user.id);
        return ResponseService.created(res, hydrated || omitPassword(user), `${role.name} created successfully`);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    } finally {
        if (!saved) cleanupSavedFiles(createdFiles);
    }
};

export const updateAnyUser = async (req, res) => {
    let saved = false;
    const createdFiles = [];
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Admin can update users");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid user id");

        const user = await userModel.findOne({
            where: { id, is_deleted: false },
            include: [{ model: roleModel, as: "role", attributes: ["id", "name"] }],
        });
        if (!user) return ResponseService.notFound(res, "User not found");

        let targetRole = user.role;
        if (req.body.roleId || req.body.role) {
            const roleResult = await resolveRoleRecord(req.body);
            if (!roleResult.role) return sendFailure(res, roleResult);
            targetRole = roleResult.role;
        }

        const roleKey = String(targetRole?.name || "").trim().toLowerCase();
        const builder = BUILDERS[roleKey] || buildCustomRoleUser;

        const current = user.get({ plain: true });
        const built = await builder(req.body, current, createdFiles);
        if (!built.values) return sendFailure(res, built);

        const values = { ...built.values };
        if (built.manualCode) values.villagerCode = built.manualCode;

        const duplicate = await findDuplicate(values, id);
        if (duplicate) return ResponseService.badRequest(res, duplicate);

        await user.update({
            ...values,
            roleId: targetRole.id,
            status: parseBool(req.body.status, user.status),
        });
        saved = true;

        if (current.photograph && current.photograph !== values.photograph) removeStoredFile(current.photograph);
        if (roleKey === "villager" && current.documentFile && current.documentFile !== values.documentFile) {
            removeStoredFile(current.documentFile);
        }

        const hydrated = await hydrateUserResponse(user.id);
        return ResponseService.success(res, `${targetRole.name} updated successfully`, hydrated || omitPassword(user));
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    } finally {
        if (!saved) cleanupSavedFiles(createdFiles);
    }
};

export const deleteAnyUser = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;
        if (!auth.isAdmin) {
            return ResponseService.forbidden(res, "Only Admin can delete users");
        }

        const { id } = req.params;
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid user id");
        if (id === auth.user.id) {
            return ResponseService.badRequest(res, "You cannot delete your own active account");
        }

        const user = await userModel.findOne({ where: { id, is_deleted: false } });
        if (!user) return ResponseService.notFound(res, "User not found");

        await user.update({ is_deleted: true });
        return ResponseService.success(res, "User deleted successfully");
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

/* ------------------------- Self-Service Profile ------------------------- */

export const getMyProfile = async (req, res) => {
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        const profile = await hydrateUserResponse(auth.user.id);
        if (!profile) return ResponseService.notFound(res, "Profile not found");
        return ResponseService.success(res, "Profile fetched successfully", profile);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateMyProfile = async (req, res) => {
    let saved = false;
    const createdFiles = [];
    try {
        const auth = await requireAuthContext(req, res);
        if (!auth) return;

        const user = await userModel.scope("withPassword").findOne({
            where: { id: auth.user.id, is_deleted: false },
            include: [{ model: roleModel, as: "role", attributes: ["id", "name"] }],
        });
        if (!user) return ResponseService.notFound(res, "User not found");

        const current = user.get({ plain: true });
        const roleKey = auth.roleKey;
        const body = req.body || {};

        const rawPhone = typeof body.phoneNumber === "string" ? body.phoneNumber.trim() : body.phoneNumber;
        const phoneNumber = rawPhone === maskPhone(current.phoneNumber)
            ? current.phoneNumber
            : pickText(body, "phoneNumber", current);
        if (!phoneNumber || !PHONE_REGEX.test(phoneNumber)) {
            return ResponseService.badRequest(res, "Phone number must be 10 digits");
        }

        const email = pickText(body, "email", current);
        if (!email && roleKey !== "villager") {
            return ResponseService.badRequest(res, "Email is required");
        }
        if (email && !EMAIL_REGEX.test(email)) {
            return ResponseService.badRequest(res, "Invalid email");
        }

        const username = pickText(body, "username", current);
        if (!username && (roleKey === "spoc" || roleKey === "stakeholder")) {
            return ResponseService.badRequest(res, "Username is required");
        }

        const photoTargetDir = roleKey === "villager" ? VILLAGER_UPLOAD_DIR : PROFILE_UPLOAD_DIR;
        const photo = resolvePhotoValue(body, current, photoTargetDir, createdFiles);
        if (photo.error) {
            return ResponseService.badRequest(res, photo.error);
        }

        const updates = {
            phoneNumber,
            email: email ? email.toLowerCase() : null,
            username,
            photograph: photo.value,
        };

        if (roleKey === "villager") {
            const firstName = pickText(body, "firstName", current);
            const lastName = pickText(body, "lastName", current);
            const fallbackFullName = pickText(body, "fullName", current);
            if (firstName && lastName) {
                updates.firstName = firstName;
                updates.lastName = lastName;
                updates.fullName = `${firstName} ${lastName}`;
            } else if (fallbackFullName) {
                updates.fullName = fallbackFullName;
            } else {
                return ResponseService.badRequest(res, "First name and last name are required");
            }

            if (body.fatherHusbandName !== undefined) {
                const fh = pickText(body, "fatherHusbandName", current);
                if (!fh) return ResponseService.badRequest(res, "Father/Husband name is required");
                updates.fatherHusbandName = fh;
            }
            if (body.gender !== undefined) {
                const gender = String(body.gender || "").toUpperCase();
                if (!GENDERS.includes(gender)) {
                    return ResponseService.badRequest(res, `Gender must be one of ${GENDERS.join(", ")}`);
                }
                updates.gender = gender;
            }
            if (body.dateOfBirth !== undefined) {
                const dobText = pickText(body, "dateOfBirth", current);
                if (dobText) {
                    const dob = new Date(`${dobText}T00:00:00Z`);
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(dobText) || Number.isNaN(dob.getTime()) || dob.toISOString().slice(0, 10) !== dobText) {
                        return ResponseService.badRequest(res, "Date of birth must be a valid YYYY-MM-DD date");
                    }
                    if (dob > new Date()) {
                        return ResponseService.badRequest(res, "Date of birth cannot be in the future");
                    }
                    updates.dateOfBirth = dobText;
                    updates.age = calcAge(dob);
                } else {
                    updates.dateOfBirth = null;
                }
            }
            if (body.religion !== undefined) updates.religion = pickText(body, "religion", current);
            if (body.category !== undefined) {
                const cat = pickText(body, "category", current);
                if (!cat) return ResponseService.badRequest(res, "Category is required");
                updates.category = cat;
            }
            if (body.caste !== undefined) updates.caste = pickText(body, "caste", current);
            if (body.voterId !== undefined) updates.voterId = pickText(body, "voterId", current);
            if (body.address !== undefined) updates.address = pickText(body, "address", current);
            if (body.khasraNumber !== undefined) updates.khasraNumber = pickText(body, "khasraNumber", current);
        } else {
            const fullName = pickText(body, "fullName", current);
            if (!fullName) return ResponseService.badRequest(res, "Full name is required");
            updates.fullName = fullName;

            if (roleKey === "stakeholder") {
                const organization = pickText(body, "organization", current);
                const designation = pickText(body, "designation", current);
                if (!organization) return ResponseService.badRequest(res, "Organization is required");
                if (!designation) return ResponseService.badRequest(res, "Designation is required");
                updates.organization = organization;
                updates.designation = designation;
            } else {
                if (body.organization !== undefined) updates.organization = pickText(body, "organization", current);
                if (body.designation !== undefined) updates.designation = pickText(body, "designation", current);
                if (body.address !== undefined) updates.address = pickText(body, "address", current);
            }
        }

        const nextPassword = body.newPassword ?? body.password;
        if (!isBlank(nextPassword)) {
            const pwd = String(nextPassword);
            if (pwd.length < MIN_PASSWORD_LENGTH) {
                return ResponseService.badRequest(res, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
            }
            if (body.confirmPassword !== undefined && pwd !== body.confirmPassword) {
                return ResponseService.badRequest(res, "Password and confirm password do not match");
            }
            if (!isBlank(body.currentPassword)) {
                const validCurrent = await bcrypt.compare(String(body.currentPassword), user.password);
                if (!validCurrent) {
                    return ResponseService.badRequest(res, "Current password is incorrect");
                }
            }
            updates.password = pwd;
        }

        const duplicate = await findDuplicate(updates, user.id);
        if (duplicate) return ResponseService.badRequest(res, duplicate);

        await user.update(updates);
        saved = true;

        if (current.photograph && current.photograph !== updates.photograph) {
            removeStoredFile(current.photograph);
        }

        const hydrated = await hydrateUserResponse(user.id);
        return ResponseService.success(res, "Profile updated successfully", hydrated);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    } finally {
        if (!saved) cleanupSavedFiles(createdFiles);
    }
};