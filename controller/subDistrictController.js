import { Op } from "sequelize";
import subDistrictModel from "../model/subDistrictModel.js";
import districtModel from "../model/districtModel.js";
import ResponseService from "../utils/httpService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const getSubDistrictData = async (req, res) => {
    try {
        const { districtId } = req.query;
        const where = { is_deleted: false };

        if (districtId) {
            if (!UUID_REGEX.test(districtId)) {
                return ResponseService.badRequest(res, 'Invalid district id');
            }
            where.districtId = districtId;
        }

        const subDistricts = await subDistrictModel.scope("withGeojson").findAll({
            where,
            include: [{
                model: districtModel,
                as: 'district',
                attributes: ['id', 'name', 'stateId'],
            }],
            order: [['name', 'ASC']],
        });
        return ResponseService.success(res, 'Success', subDistricts);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const createSubDistrict = async (req, res) => {
    try {
        const { districtId, name, status } = req.body;

        if (!districtId) return ResponseService.badRequest(res, 'District id is required');
        if (!UUID_REGEX.test(districtId)) return ResponseService.badRequest(res, 'Invalid district id');
        if (!name || !name.trim()) return ResponseService.badRequest(res, 'Sub-district name is required');

        const district = await districtModel.findOne({ where: { id: districtId, is_deleted: false } });
        if (!district) return ResponseService.notFound(res, 'District not found');

        const checkSubDistrict = await subDistrictModel.findOne({
            where: { districtId, name: { [Op.iLike]: name.trim() }, is_deleted: false },
        });
        if (checkSubDistrict) return ResponseService.badRequest(res, 'Sub-district already exist in this district');

        const subDistrict = await subDistrictModel.create({
            districtId,
            name: name.trim(),
            status: status ?? true,
        });
        return ResponseService.created(res, subDistrict, 'Sub-district created successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateSubDistrict = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Sub-district id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid sub-district id');

        const subDistrict = await subDistrictModel.findOne({ where: { id, is_deleted: false } });
        if (!subDistrict) return ResponseService.notFound(res, 'Sub-district not found');

        const { name, status } = req.body;
        if (!name || !name.trim()) return ResponseService.badRequest(res, 'Sub-district name is required');

        const districtId = req.body.districtId === undefined ? subDistrict.districtId : req.body.districtId;
        if (!UUID_REGEX.test(districtId)) return ResponseService.badRequest(res, 'Invalid district id');

        if (districtId !== subDistrict.districtId) {
            const district = await districtModel.findOne({ where: { id: districtId, is_deleted: false } });
            if (!district) return ResponseService.notFound(res, 'District not found');
        }

        const duplicate = await subDistrictModel.findOne({
            where: {
                districtId,
                name: { [Op.iLike]: name.trim() },
                is_deleted: false,
                id: { [Op.ne]: id },
            },
        });
        if (duplicate) return ResponseService.badRequest(res, 'Sub-district already exist in this district');

        await subDistrict.update({
            districtId,
            name: name.trim(),
            status: status ?? subDistrict.status,
        });
        return ResponseService.success(res, 'Sub-district updated successfully', subDistrict);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const deleteSubDistrict = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Sub-district id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid sub-district id');

        const subDistrict = await subDistrictModel.findOne({ where: { id, is_deleted: false } });
        if (!subDistrict) return ResponseService.notFound(res, 'Sub-district not found');

        await subDistrict.update({ is_deleted: true });
        return ResponseService.success(res, 'Sub-district deleted successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};
