import { Op } from "sequelize";
import gramPanchayatModel from "../model/gramPanchayatModel.js";
import blockModel from "../model/blockModel.js";
import ResponseService from "../utils/httpService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const getGramPanchayatData = async (req, res) => {
    try {
        const { blockId } = req.query;
        const where = { is_deleted: false };

        if (blockId) {
            if (!UUID_REGEX.test(blockId)) {
                return ResponseService.badRequest(res, 'Invalid block id');
            }
            where.blockId = blockId;
        }

        const gramPanchayats = await gramPanchayatModel.scope("withGeojson").findAll({
            where,
            include: [{
                model: blockModel,
                as: 'block',
                attributes: ['id', 'name', 'subDistrictId'],
            }],
            order: [['name', 'ASC']],
        });
        return ResponseService.success(res, 'Success', gramPanchayats);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const createGramPanchayat = async (req, res) => {
    try {
        const { blockId, name, code, geojson, status } = req.body;

        if (!blockId) return ResponseService.badRequest(res, 'Block id is required');
        if (!UUID_REGEX.test(blockId)) return ResponseService.badRequest(res, 'Invalid block id');
        if (!name || !name.trim()) return ResponseService.badRequest(res, 'Gram panchayat name is required');
        if (code !== undefined && code !== null && typeof code !== 'string' && typeof code !== 'number') {
            return ResponseService.badRequest(res, 'Invalid gram panchayat code');
        }
        if (geojson !== undefined && geojson !== null && (typeof geojson !== 'object' || Array.isArray(geojson))) {
            return ResponseService.badRequest(res, 'Invalid geojson object');
        }

        const block = await blockModel.findOne({ where: { id: blockId, is_deleted: false } });
        if (!block) return ResponseService.notFound(res, 'Block not found');

        const check = await gramPanchayatModel.findOne({
            where: { blockId, name: { [Op.iLike]: name.trim() }, is_deleted: false },
        });
        if (check) return ResponseService.badRequest(res, 'Gram panchayat already exist in this block');

        const normalizedCode = code === undefined || code === null || String(code).trim() === ''
            ? null
            : String(code).trim();

        const gramPanchayat = await gramPanchayatModel.create({
            blockId,
            name: name.trim(),
            code: normalizedCode,
            geojson: geojson ?? null,
            status: status ?? true,
        });
        return ResponseService.created(res, gramPanchayat, 'Gram panchayat created successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateGramPanchayat = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Gram panchayat id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid gram panchayat id');

        const gramPanchayat = await gramPanchayatModel.scope("withGeojson").findOne({ where: { id, is_deleted: false } });
        if (!gramPanchayat) return ResponseService.notFound(res, 'Gram panchayat not found');

        const { name, code, geojson, status } = req.body;
        if (!name || !name.trim()) return ResponseService.badRequest(res, 'Gram panchayat name is required');
        if (code !== undefined && code !== null && typeof code !== 'string' && typeof code !== 'number') {
            return ResponseService.badRequest(res, 'Invalid gram panchayat code');
        }
        if (geojson !== undefined && geojson !== null && (typeof geojson !== 'object' || Array.isArray(geojson))) {
            return ResponseService.badRequest(res, 'Invalid geojson object');
        }

        const blockId = req.body.blockId === undefined ? gramPanchayat.blockId : req.body.blockId;
        if (!UUID_REGEX.test(blockId)) return ResponseService.badRequest(res, 'Invalid block id');

        if (blockId !== gramPanchayat.blockId) {
            const block = await blockModel.findOne({ where: { id: blockId, is_deleted: false } });
            if (!block) return ResponseService.notFound(res, 'Block not found');
        }

        const duplicate = await gramPanchayatModel.findOne({
            where: {
                blockId,
                name: { [Op.iLike]: name.trim() },
                is_deleted: false,
                id: { [Op.ne]: id },
            },
        });
        if (duplicate) return ResponseService.badRequest(res, 'Gram panchayat already exist in this block');

        const nextCode = code === undefined
            ? gramPanchayat.code
            : (code === null || String(code).trim() === '' ? null : String(code).trim());
        const nextGeojson = geojson === undefined ? gramPanchayat.geojson : geojson;

        await gramPanchayat.update({
            blockId,
            name: name.trim(),
            code: nextCode,
            geojson: nextGeojson,
            status: status ?? gramPanchayat.status,
        });
        return ResponseService.success(res, 'Gram panchayat updated successfully', gramPanchayat);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const deleteGramPanchayat = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Gram panchayat id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid gram panchayat id');

        const gramPanchayat = await gramPanchayatModel.findOne({ where: { id, is_deleted: false } });
        if (!gramPanchayat) return ResponseService.notFound(res, 'Gram panchayat not found');

        await gramPanchayat.update({ is_deleted: true });
        return ResponseService.success(res, 'Gram panchayat deleted successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};