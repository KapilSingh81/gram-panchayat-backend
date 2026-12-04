// controller/spocController.js
import { Op, fn, col, where as sqlWhere } from "sequelize";
import spocMasterModel, { SPOC_TYPES } from "../model/spocMasterModel.js";
import stateModel from "../model/stateModel.js";
import districtModel from "../model/districtModel.js";
import subDistrictModel from "../model/subDistrictModel.js";
import blockModel from "../model/blockModel.js";
import gramPanchayatModel from "../model/gramPanchayatModel.js";
import villageMasterModel from "../model/villageMasterModel.js";
import ResponseService from "../utils/httpService.js";
import { maskPhone, maskUserSensitiveFields } from "../utils/helper.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\d{10}$/;
const MIN_PASSWORD_LENGTH = 8;

const omitPassword = (spoc) => {
    const { password, ...rest } = spoc.get({ plain: true });
    return maskUserSensitiveFields(rest);
};

// Case-insensitive exact match (no LIKE wildcard issues with "_" or "%")
const lowerEq = (column, value) => sqlWhere(fn("lower", col(column)), value.toLowerCase());

// Validates and normalises the assignment area. Returns { error } or { values }.
const resolveArea = async (body, current = {}) => {
    const pick = (key) => (body[key] === undefined ? current[key] : body[key]);

    const spocType = pick("spocType");
    if (!SPOC_TYPES.includes(spocType)) {
        return { error: `spocType must be one of ${SPOC_TYPES.join(', ')}` };
    }

    const ids = {};
    for (const key of ["stateId", "districtId", "subDistrictId", "blockId", "gramPanchayatId"]) {
        const value = pick(key) || null;
        if (value && !UUID_REGEX.test(value)) return { error: `Invalid ${key}` };
        ids[key] = value;
    }
    if (!ids.blockId && !ids.gramPanchayatId) {
        return { error: 'Block id or gram panchayat id is required' };
    }

    let gramPanchayat = null;
    if (ids.gramPanchayatId) {
        gramPanchayat = await gramPanchayatModel.findOne({
            where: { id: ids.gramPanchayatId, is_deleted: false },
        });
        if (!gramPanchayat) return { notFound: 'Gram panchayat not found' };

        if (ids.blockId && gramPanchayat.blockId !== ids.blockId) {
            return { error: 'Gram panchayat does not belong to the selected block' };
        }
        if (!ids.blockId) ids.blockId = gramPanchayat.blockId;
    }

    const checks = [
        ['stateId', stateModel, 'State not found'],
        ['districtId', districtModel, 'District not found'],
        ['subDistrictId', subDistrictModel, 'Sub-district not found'],
        ['blockId', blockModel, 'Block not found'],
    ];
    const resolvedRecords = {};
    for (const [key, model, message] of checks) {
        if (ids[key]) {
            const record = await model.findOne({ where: { id: ids[key], is_deleted: false } });
            if (!record) return { notFound: message };
            resolvedRecords[key] = record;
        }
    }

    if (resolvedRecords.blockId) {
        if (ids.subDistrictId && resolvedRecords.blockId.subDistrictId !== ids.subDistrictId) {
            return { error: 'Block does not belong to the selected sub-district' };
        }
        if (!ids.subDistrictId) {
            ids.subDistrictId = resolvedRecords.blockId.subDistrictId;
        }
    }

    // Villages
    const rawVillages = pick("villageIds");
    if (!Array.isArray(rawVillages) || rawVillages.length === 0) {
        return { error: 'Select at least one village' };
    }
    if (rawVillages.some((id) => typeof id !== 'string' || !UUID_REGEX.test(id))) {
        return { error: 'villageIds must be an array of valid village ids' };
    }
    const villageIds = [...new Set(rawVillages)];
    if (spocType === 'SINGLE' && villageIds.length !== 1) {
        return { error: 'Single village SPOC must have exactly one village' };
    }

    const count = await villageMasterModel.count({
        where: ids.gramPanchayatId
            ? { id: villageIds, gramPanchayatId: ids.gramPanchayatId, is_deleted: false }
            : {
                  id: villageIds,
                  is_deleted: false,
                  [Op.or]: [{ blockId: ids.blockId }, { '$gramPanchayat.blockId$': ids.blockId }],
              },
        include: ids.gramPanchayatId
            ? []
            : [{ model: gramPanchayatModel, as: 'gramPanchayat', attributes: [], required: false }],
    });
    if (count !== villageIds.length) {
        return {
            error: ids.gramPanchayatId
                ? 'One or more villages are invalid or do not belong to the selected gram panchayat'
                : 'One or more villages are invalid or do not belong to the selected block',
        };
    }

    return { values: { spocType, ...ids, villageIds } };
};

const sendAreaFailure = (res, result) =>
    result.notFound
        ? ResponseService.notFound(res, result.notFound)
        : ResponseService.badRequest(res, result.error);

const attachVillages = async (spocs) => {
    const plain = spocs.map((s) => s.get({ plain: true }));
    const allIds = [...new Set(plain.flatMap((s) => s.villageIds))];
    const villages = allIds.length
        ? await villageMasterModel.findAll({
            where: { id: allIds, is_deleted: false },
            attributes: ['id', 'name'],
        })
        : [];
    const byId = new Map(villages.map((v) => [v.id, { id: v.id, name: v.name }]));
    return plain.map((s) => maskUserSensitiveFields({
        ...s,
        villages: s.villageIds.map((id) => byId.get(id)).filter(Boolean),
    }));
};

export const getSpocData = async (req, res) => {
    try {
        const { subDistrictId, blockId, gramPanchayatId, villageId, spocType } = req.query;
        const where = { is_deleted: false };

        if (subDistrictId) {
            if (!UUID_REGEX.test(subDistrictId)) return ResponseService.badRequest(res, 'Invalid sub-district id');
            where.subDistrictId = subDistrictId;
        }
        if (blockId) {
            if (!UUID_REGEX.test(blockId)) return ResponseService.badRequest(res, 'Invalid block id');
            where.blockId = blockId;
        }
        if (gramPanchayatId) {
            if (!UUID_REGEX.test(gramPanchayatId)) return ResponseService.badRequest(res, 'Invalid gram panchayat id');
            where.gramPanchayatId = gramPanchayatId;
        }
        if (villageId) {
            if (!UUID_REGEX.test(villageId)) return ResponseService.badRequest(res, 'Invalid village id');
            where.villageIds = { [Op.contains]: [villageId] };
        }
        if (spocType) {
            if (!SPOC_TYPES.includes(spocType)) return ResponseService.badRequest(res, 'Invalid spoc type');
            where.spocType = spocType;
        }

        const spocs = await spocMasterModel.findAll({
            where,
            include: [
                { model: stateModel, as: 'state', attributes: ['id', 'name'] },
                { model: districtModel, as: 'district', attributes: ['id', 'name'] },
                { model: subDistrictModel, as: 'subDistrict', attributes: ['id', 'name'] },
                { model: blockModel, as: 'block', attributes: ['id', 'name'] },
                { model: gramPanchayatModel, as: 'gramPanchayat', attributes: ['id', 'name'] },
            ],
            order: [['fullName', 'ASC']],
        });
        return ResponseService.success(res, 'Success', await attachVillages(spocs));
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const createSpoc = async (req, res) => {
    try {
        const { username, email, password, confirmPassword, fullName, phoneNumber, status } = req.body;

        if (!username || !username.trim()) return ResponseService.badRequest(res, 'Username is required');
        if (!email || !EMAIL_REGEX.test(email.trim())) return ResponseService.badRequest(res, 'Valid email is required');
        if (!password) return ResponseService.badRequest(res, 'Password is required');
        if (password.length < MIN_PASSWORD_LENGTH) {
            return ResponseService.badRequest(res, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
        }
        if (password !== confirmPassword) return ResponseService.badRequest(res, 'Password and confirm password do not match');
        if (!fullName || !fullName.trim()) return ResponseService.badRequest(res, 'Full name is required');
        if (!phoneNumber || !PHONE_REGEX.test(String(phoneNumber).trim())) {
            return ResponseService.badRequest(res, 'Phone number must be 10 digits');
        }

        const area = await resolveArea(req.body);
        if (!area.values) return sendAreaFailure(res, area);

        const cleanUsername = username.trim();
        const cleanEmail = email.trim().toLowerCase();

        const usernameTaken = await spocMasterModel.findOne({
            where: { [Op.and]: [lowerEq('username', cleanUsername), { is_deleted: false }] },
        });
        if (usernameTaken) return ResponseService.badRequest(res, 'Username already exist');

        const emailTaken = await spocMasterModel.findOne({
            where: { [Op.and]: [lowerEq('email', cleanEmail), { is_deleted: false }] },
        });
        if (emailTaken) return ResponseService.badRequest(res, 'Email already exist');

        const spoc = await spocMasterModel.create({
            username: cleanUsername,
            email: cleanEmail,
            password,
            fullName: fullName.trim(),
            phoneNumber: String(phoneNumber).trim(),
            ...area.values,
            status: status ?? true,
        });
        return ResponseService.created(res, omitPassword(spoc), 'SPOC created successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateSpoc = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'SPOC id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid SPOC id');

        const spoc = await spocMasterModel.findOne({ where: { id, is_deleted: false } });
        if (!spoc) return ResponseService.notFound(res, 'SPOC not found');

        const { username, email, password, confirmPassword, fullName, phoneNumber, status } = req.body;

        if (!username || !username.trim()) return ResponseService.badRequest(res, 'Username is required');
        if (!email || !EMAIL_REGEX.test(email.trim())) return ResponseService.badRequest(res, 'Valid email is required');
        if (!fullName || !fullName.trim()) return ResponseService.badRequest(res, 'Full name is required');
        const rawPhone = phoneNumber !== undefined && phoneNumber !== null ? String(phoneNumber).trim() : "";
        const resolvedPhone = rawPhone === maskPhone(spoc.phoneNumber) ? spoc.phoneNumber : rawPhone;
        if (!resolvedPhone || !PHONE_REGEX.test(resolvedPhone)) {
            return ResponseService.badRequest(res, 'Phone number must be 10 digits');
        }

        // Password is optional on update; only changed when sent
        const hasPassword = password !== undefined && password !== null && password !== '';
        if (hasPassword) {
            if (password.length < MIN_PASSWORD_LENGTH) {
                return ResponseService.badRequest(res, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
            }
            if (password !== confirmPassword) return ResponseService.badRequest(res, 'Password and confirm password do not match');
        }

        const area = await resolveArea(req.body, spoc.get({ plain: true }));
        if (!area.values) return sendAreaFailure(res, area);

        const cleanUsername = username.trim();
        const cleanEmail = email.trim().toLowerCase();

        const usernameTaken = await spocMasterModel.findOne({
            where: { [Op.and]: [lowerEq('username', cleanUsername), { is_deleted: false, id: { [Op.ne]: id } }] },
        });
        if (usernameTaken) return ResponseService.badRequest(res, 'Username already exist');

        const emailTaken = await spocMasterModel.findOne({
            where: { [Op.and]: [lowerEq('email', cleanEmail), { is_deleted: false, id: { [Op.ne]: id } }] },
        });
        if (emailTaken) return ResponseService.badRequest(res, 'Email already exist');

        await spoc.update({
            username: cleanUsername,
            email: cleanEmail,
            fullName: fullName.trim(),
            phoneNumber: resolvedPhone,
            ...(hasPassword && { password }),
            ...area.values,
            status: status ?? spoc.status,
        });
        return ResponseService.success(res, 'SPOC updated successfully', omitPassword(spoc));
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const deleteSpoc = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'SPOC id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid SPOC id');

        const spoc = await spocMasterModel.findOne({ where: { id, is_deleted: false } });
        if (!spoc) return ResponseService.notFound(res, 'SPOC not found');

        await spoc.update({ is_deleted: true });
        return ResponseService.success(res, 'SPOC deleted successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};