import { Op } from "sequelize";
import blockModel from "../model/blockModel.js";
import districtModel from "../model/districtModel.js";
import ResponseService from "../utils/httpService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const getBlockData = async (req, res) => {
    try {
        const { districtId } = req.query;
        const where = { is_deleted: false };

        if (districtId) {
            if (!UUID_REGEX.test(districtId)) {
                return ResponseService.badRequest(res, 'Invalid district id');
            }
            where.districtId = districtId;
        }

        const blocks = await blockModel.scope("withGeojson").findAll({
            where,
            include: [{
                model: districtModel,
                as: 'district',
                attributes: ['id', 'name', 'stateId'],
            }],
            order: [['name', 'ASC']],
        });
        return ResponseService.success(res, 'Success', blocks);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const createBlock = async (req, res) => {
    try {
        const { districtId, name, status } = req.body;

        if (!districtId) return ResponseService.badRequest(res, 'District id is required');
        if (!UUID_REGEX.test(districtId)) return ResponseService.badRequest(res, 'Invalid district id');
        if (!name || !name.trim()) return ResponseService.badRequest(res, 'Block name is required');

        const district = await districtModel.findOne({ where: { id: districtId, is_deleted: false } });
        if (!district) return ResponseService.notFound(res, 'District not found');

        const checkBlock = await blockModel.findOne({
            where: { districtId, name: { [Op.iLike]: name.trim() }, is_deleted: false },
        });
        if (checkBlock) return ResponseService.badRequest(res, 'Block already exist in this district');

        const block = await blockModel.create({
            districtId,
            name: name.trim(),
            status: status ?? true,
        });
        return ResponseService.created(res, block, 'Block created successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateBlock = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Block id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid block id');

        const block = await blockModel.findOne({ where: { id, is_deleted: false } });
        if (!block) return ResponseService.notFound(res, 'Block not found');

        const { name, status } = req.body;
        if (!name || !name.trim()) return ResponseService.badRequest(res, 'Block name is required');

        const districtId = req.body.districtId === undefined ? block.districtId : req.body.districtId;
        if (!UUID_REGEX.test(districtId)) return ResponseService.badRequest(res, 'Invalid district id');

        if (districtId !== block.districtId) {
            const district = await districtModel.findOne({ where: { id: districtId, is_deleted: false } });
            if (!district) return ResponseService.notFound(res, 'District not found');
        }

        const duplicate = await blockModel.findOne({
            where: {
                districtId,
                name: { [Op.iLike]: name.trim() },
                is_deleted: false,
                id: { [Op.ne]: id },
            },
        });
        if (duplicate) return ResponseService.badRequest(res, 'Block already exist in this district');

        await block.update({
            districtId,
            name: name.trim(),
            status: status ?? block.status,
        });
        return ResponseService.success(res, 'Block updated successfully', block);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const deleteBlock = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Block id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid block id');

        const block = await blockModel.findOne({ where: { id, is_deleted: false } });
        if (!block) return ResponseService.notFound(res, 'Block not found');

        await block.update({ is_deleted: true });
        return ResponseService.success(res, 'Block deleted successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};