import { Op } from "sequelize";
import villageMasterModel from "../model/villageMasterModel.js";
import blockModel from "../model/blockModel.js";
import gramPanchayatModel from "../model/gramPanchayatModel.js";
import ResponseService from "../utils/httpService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const NUMERIC_FIELDS = {
    femalePopulation: true,
    malePopulation: true,
    area: false,
    totalHospital: true,
    totalSchool: true,
    primarySchool: true,
    secondarySchool: true,
    totalRoads: true,
    totalShops: true,
};

const ARRAY_FIELDS = ['crops', 'diseases'];

// Missing values default to 0 on create and keep the current value on update.
const parseNumericFields = (body, current = {}) => {
    const values = {};
    for (const [field, integer] of Object.entries(NUMERIC_FIELDS)) {
        const raw = body[field];
        if (raw === undefined || raw === null || raw === '') {
            values[field] = current[field] ?? 0;
            continue;
        }
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 0 || (integer && !Number.isInteger(num))) {
            return { error: `${field} must be a non-negative ${integer ? 'integer' : 'number'}` };
        }
        values[field] = num;
    }
    return { values };
};

const parseArrayFields = (body, current = {}) => {
    const values = {};
    for (const field of ARRAY_FIELDS) {
        const raw = body[field];
        if (raw === undefined || raw === null) {
            values[field] = current[field] ?? [];
            continue;
        }
        const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : null;
        if (!list || list.some((item) => typeof item !== 'string')) {
            return { error: `${field} must be an array of strings` };
        }
        values[field] = [...new Set(list.map((item) => item.trim()).filter(Boolean))];
    }
    return { values };
};

const parseVillageFields = (body, current = {}) => {
    const numeric = parseNumericFields(body, current);
    if (numeric.error) return { error: numeric.error };

    const arrays = parseArrayFields(body, current);
    if (arrays.error) return { error: arrays.error };

    const values = { ...numeric.values, ...arrays.values };
    if (values.primarySchool + values.secondarySchool > values.totalSchool) {
        return { error: 'primarySchool + secondarySchool cannot exceed totalSchool' };
    }
    return { values };
};

// Resolves blockId and gramPanchayatId; requires at least one and keeps them consistent.
const resolveVillageParents = async (body, current = null) => {
    const hasBlock = body.blockId !== undefined;
    const hasGp = body.gramPanchayatId !== undefined;

    let gramPanchayatId = hasGp ? (body.gramPanchayatId || null) : (current?.gramPanchayatId ?? null);
    let blockId = hasBlock
        ? (body.blockId || null)
        : (current && hasGp ? null : (current?.blockId ?? null));

    if (!blockId && !gramPanchayatId) {
        return { error: 'Block id or gram panchayat id is required' };
    }
    if (blockId && !UUID_REGEX.test(blockId)) {
        return { error: 'Invalid block id' };
    }
    if (gramPanchayatId && !UUID_REGEX.test(gramPanchayatId)) {
        return { error: 'Invalid gram panchayat id' };
    }

    if (blockId) {
        const block = await blockModel.findOne({ where: { id: blockId, is_deleted: false } });
        if (!block) return { notFound: 'Block not found' };
    }

    if (gramPanchayatId) {
        const gramPanchayat = await gramPanchayatModel.findOne({
            where: { id: gramPanchayatId, is_deleted: false },
        });
        if (!gramPanchayat) return { notFound: 'Gram panchayat not found' };
        if (blockId && gramPanchayat.blockId !== blockId) {
            return { error: 'Gram panchayat does not belong to the selected block' };
        }
        if (!blockId) blockId = gramPanchayat.blockId;
    }

    return { blockId, gramPanchayatId };
};

export const getVillageData = async (req, res) => {
    try {
        const { blockId, gramPanchayatId } = req.query;
        const where = { is_deleted: false };

        if (blockId) {
            if (!UUID_REGEX.test(blockId)) {
                return ResponseService.badRequest(res, 'Invalid block id');
            }
            where[Op.or] = [{ blockId }, { '$gramPanchayat.blockId$': blockId }];
        }

        if (gramPanchayatId) {
            if (!UUID_REGEX.test(gramPanchayatId)) {
                return ResponseService.badRequest(res, 'Invalid gram panchayat id');
            }
            where.gramPanchayatId = gramPanchayatId;
        }

        const villages = await villageMasterModel.scope("withGeojson").findAll({
            where,
            include: [
                {
                    model: blockModel,
                    as: 'block',
                    attributes: ['id', 'name', 'subDistrictId'],
                },
                {
                    model: gramPanchayatModel,
                    as: 'gramPanchayat',
                    attributes: ['id', 'name', 'blockId'],
                },
            ],
            order: [['name', 'ASC']],
        });
        return ResponseService.success(res, 'Success', villages);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const createVillage = async (req, res) => {
    try {
        const { name, status } = req.body;
        if (!name || !name.trim()) return ResponseService.badRequest(res, 'Village name is required');

        const parents = await resolveVillageParents(req.body);
        if (parents.error) return ResponseService.badRequest(res, parents.error);
        if (parents.notFound) return ResponseService.notFound(res, parents.notFound);

        const { error, values } = parseVillageFields(req.body);
        if (error) return ResponseService.badRequest(res, error);

        const { blockId, gramPanchayatId } = parents;
        const scope = gramPanchayatId ? { gramPanchayatId } : { blockId, gramPanchayatId: null };
        const check = await villageMasterModel.findOne({
            where: { ...scope, name: { [Op.iLike]: name.trim() }, is_deleted: false },
        });
        if (check) {
            return ResponseService.badRequest(
                res,
                gramPanchayatId ? 'Village already exist in this gram panchayat' : 'Village already exist in this block'
            );
        }

        const village = await villageMasterModel.create({
            blockId,
            gramPanchayatId,
            name: name.trim(),
            ...values,
            status: status ?? true,
        });
        return ResponseService.created(res, village, 'Village created successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateVillage = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Village id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid village id');

        const village = await villageMasterModel.findOne({ where: { id, is_deleted: false } });
        if (!village) return ResponseService.notFound(res, 'Village not found');

        const { name, status } = req.body;
        if (!name || !name.trim()) return ResponseService.badRequest(res, 'Village name is required');

        const { error, values } = parseVillageFields(req.body, village.get());
        if (error) return ResponseService.badRequest(res, error);

        const parents = await resolveVillageParents(req.body, village);
        if (parents.error) return ResponseService.badRequest(res, parents.error);
        if (parents.notFound) return ResponseService.notFound(res, parents.notFound);

        const { blockId, gramPanchayatId } = parents;
        const scope = gramPanchayatId ? { gramPanchayatId } : { blockId, gramPanchayatId: null };
        const duplicate = await villageMasterModel.findOne({
            where: {
                ...scope,
                name: { [Op.iLike]: name.trim() },
                is_deleted: false,
                id: { [Op.ne]: id },
            },
        });
        if (duplicate) {
            return ResponseService.badRequest(
                res,
                gramPanchayatId ? 'Village already exist in this gram panchayat' : 'Village already exist in this block'
            );
        }

        await village.update({
            blockId,
            gramPanchayatId,
            name: name.trim(),
            ...values,
            status: status ?? village.status,
        });
        return ResponseService.success(res, 'Village updated successfully', village);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const deleteVillage = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Village id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid village id');

        const village = await villageMasterModel.findOne({ where: { id, is_deleted: false } });
        if (!village) return ResponseService.notFound(res, 'Village not found');

        await village.update({ is_deleted: true });
        return ResponseService.success(res, 'Village deleted successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};