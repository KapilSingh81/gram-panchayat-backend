import { Op } from "sequelize";
import villageMasterModel from "../model/villageMasterModel.js";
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

export const getVillageData = async (req, res) => {
    try {
        const { gramPanchayatId } = req.query;
        const where = { is_deleted: false };

        if (gramPanchayatId) {
            if (!UUID_REGEX.test(gramPanchayatId)) {
                return ResponseService.badRequest(res, 'Invalid gram panchayat id');
            }
            where.gramPanchayatId = gramPanchayatId;
        }

        const villages = await villageMasterModel.findAll({
            where,
            include: [{
                model: gramPanchayatModel,
                as: 'gramPanchayat',
                attributes: ['id', 'name', 'blockId'],
            }],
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
        const { gramPanchayatId, name, status } = req.body;

        if (!gramPanchayatId) return ResponseService.badRequest(res, 'Gram panchayat id is required');
        if (!UUID_REGEX.test(gramPanchayatId)) return ResponseService.badRequest(res, 'Invalid gram panchayat id');
        if (!name || !name.trim()) return ResponseService.badRequest(res, 'Village name is required');

        const { error, values } = parseVillageFields(req.body);
        if (error) return ResponseService.badRequest(res, error);

        const gramPanchayat = await gramPanchayatModel.findOne({
            where: { id: gramPanchayatId, is_deleted: false },
        });
        if (!gramPanchayat) return ResponseService.notFound(res, 'Gram panchayat not found');

        const check = await villageMasterModel.findOne({
            where: { gramPanchayatId, name: { [Op.iLike]: name.trim() }, is_deleted: false },
        });
        if (check) return ResponseService.badRequest(res, 'Village already exist in this gram panchayat');

        const village = await villageMasterModel.create({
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

        const gramPanchayatId = req.body.gramPanchayatId === undefined
            ? village.gramPanchayatId
            : req.body.gramPanchayatId;
        if (!UUID_REGEX.test(gramPanchayatId)) return ResponseService.badRequest(res, 'Invalid gram panchayat id');

        if (gramPanchayatId !== village.gramPanchayatId) {
            const gramPanchayat = await gramPanchayatModel.findOne({
                where: { id: gramPanchayatId, is_deleted: false },
            });
            if (!gramPanchayat) return ResponseService.notFound(res, 'Gram panchayat not found');
        }

        const duplicate = await villageMasterModel.findOne({
            where: {
                gramPanchayatId,
                name: { [Op.iLike]: name.trim() },
                is_deleted: false,
                id: { [Op.ne]: id },
            },
        });
        if (duplicate) return ResponseService.badRequest(res, 'Village already exist in this gram panchayat');

        await village.update({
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