import { Op } from "sequelize";
import districtModel from "../model/districtModel.js";
import stateModel from "../model/stateModel.js";
import ResponseService from "../utils/httpService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const getDistrictData = async (req, res) => {
    try {
        const { stateId } = req.query;
        const where = { is_deleted: false };

        if (stateId) {
            if (!UUID_REGEX.test(stateId)) {
                return ResponseService.badRequest(res, 'Invalid state id');
            }
            where.stateId = stateId;
        }

        const districts = await districtModel.scope("withGeojson").findAll({
            where,
            include: [{
                model: stateModel,
                as: 'state',
                attributes: ['id', 'stateName', 'countryId'],
            }],
            order: [['name', 'ASC']],
        });
        return ResponseService.success(res, 'Success', districts);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const createDistrict = async (req, res) => {
    try {
        const { stateId, name, status } = req.body;

        if (!stateId) return ResponseService.badRequest(res, 'State id is required');
        if (!UUID_REGEX.test(stateId)) return ResponseService.badRequest(res, 'Invalid state id');
        if (!name || !name.trim()) {
            return ResponseService.badRequest(res, 'District name is required');
        }

        const state = await stateModel.findOne({
            where: { id: stateId, is_deleted: false },
        });
        if (!state) return ResponseService.notFound(res, 'State not found');

        const checkDistrict = await districtModel.findOne({
            where: {
                stateId,
                name: { [Op.iLike]: name.trim() },
                is_deleted: false,
            },
        });
        if (checkDistrict) {
            return ResponseService.badRequest(res, 'District already exist in this state');
        }

        const district = await districtModel.create({
            stateId,
            name: name.trim(),
            status: status ?? true,
        });
        return ResponseService.created(res, district, 'District created successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateDistrict = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'District id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid district id');

        const district = await districtModel.findOne({
            where: { id, is_deleted: false },
        });
        if (!district) return ResponseService.notFound(res, 'District not found');

        const { name, status } = req.body;
        if (!name || !name.trim()) {
            return ResponseService.badRequest(res, 'District name is required');
        }

        const stateId = req.body.stateId === undefined ? district.stateId : req.body.stateId;
        if (!UUID_REGEX.test(stateId)) return ResponseService.badRequest(res, 'Invalid state id');

        if (stateId !== district.stateId) {
            const state = await stateModel.findOne({
                where: { id: stateId, is_deleted: false },
            });
            if (!state) return ResponseService.notFound(res, 'State not found');
        }

        const duplicate = await districtModel.findOne({
            where: {
                stateId,
                name: { [Op.iLike]: name.trim() },
                is_deleted: false,
                id: { [Op.ne]: id },
            },
        });
        if (duplicate) {
            return ResponseService.badRequest(res, 'District already exist in this state');
        }

        await district.update({
            stateId,
            name: name.trim(),
            status: status ?? district.status,
        });
        return ResponseService.success(res, 'District updated successfully', district);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const deleteDistrict = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'District id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid district id');

        const district = await districtModel.findOne({
            where: { id, is_deleted: false },
        });
        if (!district) return ResponseService.notFound(res, 'District not found');

        await district.update({ is_deleted: true });
        return ResponseService.success(res, 'District deleted successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};