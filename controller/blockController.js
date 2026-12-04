import { Op } from "sequelize";
import blockModel from "../model/blockModel.js";
import subDistrictModel from "../model/subDistrictModel.js";
import ResponseService from "../utils/httpService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const getBlockData = async (req, res) => {
    try {
        const { subDistrictId } = req.query;
        const where = { is_deleted: false };

        if (subDistrictId) {
            if (!UUID_REGEX.test(subDistrictId)) {
                return ResponseService.badRequest(res, 'Invalid sub-district id');
            }
            where.subDistrictId = subDistrictId;
        }

        const blocks = await blockModel.scope("withGeojson").findAll({
            where,
            include: [{
                model: subDistrictModel,
                as: 'subDistrict',
                attributes: ['id', 'name', 'districtId'],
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
        const { subDistrictId, name, status } = req.body;

        if (!subDistrictId) return ResponseService.badRequest(res, 'Sub-district id is required');
        if (!UUID_REGEX.test(subDistrictId)) return ResponseService.badRequest(res, 'Invalid sub-district id');
        if (!name || !name.trim()) return ResponseService.badRequest(res, 'Block name is required');

        const subDistrict = await subDistrictModel.findOne({ where: { id: subDistrictId, is_deleted: false } });
        if (!subDistrict) return ResponseService.notFound(res, 'Sub-district not found');

        const checkBlock = await blockModel.findOne({
            where: { subDistrictId, name: { [Op.iLike]: name.trim() }, is_deleted: false },
        });
        if (checkBlock) return ResponseService.badRequest(res, 'Block already exist in this sub-district');

        const block = await blockModel.create({
            subDistrictId,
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

        const subDistrictId = req.body.subDistrictId === undefined ? block.subDistrictId : req.body.subDistrictId;
        if (!UUID_REGEX.test(subDistrictId)) return ResponseService.badRequest(res, 'Invalid sub-district id');

        if (subDistrictId !== block.subDistrictId) {
            const subDistrict = await subDistrictModel.findOne({ where: { id: subDistrictId, is_deleted: false } });
            if (!subDistrict) return ResponseService.notFound(res, 'Sub-district not found');
        }

        const duplicate = await blockModel.findOne({
            where: {
                subDistrictId,
                name: { [Op.iLike]: name.trim() },
                is_deleted: false,
                id: { [Op.ne]: id },
            },
        });
        if (duplicate) return ResponseService.badRequest(res, 'Block already exist in this sub-district');

        await block.update({
            subDistrictId,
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