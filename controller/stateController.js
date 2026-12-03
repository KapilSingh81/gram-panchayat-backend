import { Op } from "sequelize";
import stateModel from "../model/stateModel.js";
import countryModel from "../model/countryModel.js";
import ResponseService from "../utils/httpService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const getStateData = async (req, res) => {
    try {
        const { countryId } = req.query;
        const where = { is_deleted: false };

        if (countryId) {
            if (!UUID_REGEX.test(countryId)) {
                return ResponseService.badRequest(res, 'Invalid country id');
            }
            where.countryId = countryId;
        }

        const states = await stateModel.scope("withGeojson").findAll({
            where,
            include: [{
                model: countryModel,
                as: 'country',
                attributes: ['id', 'name', 'countryCode'],
            }],
            order: [['stateName', 'ASC']],
        });
        return ResponseService.success(res, 'Success', states);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const createState = async (req, res) => {
    try {
        const { countryId, stateName, status } = req.body;

        if (!countryId) return ResponseService.badRequest(res, 'Country id is required');
        if (!UUID_REGEX.test(countryId)) return ResponseService.badRequest(res, 'Invalid country id');
        if (!stateName || !stateName.trim()) {
            return ResponseService.badRequest(res, 'State name is required');
        }

        const country = await countryModel.findOne({
            where: { id: countryId, is_deleted: false },
        });
        if (!country) return ResponseService.notFound(res, 'Country not found');

        const checkState = await stateModel.findOne({
            where: {
                countryId,
                stateName: { [Op.iLike]: stateName.trim() },
                is_deleted: false,
            },
        });
        if (checkState) {
            return ResponseService.badRequest(res, 'State already exist in this country');
        }

        const state = await stateModel.create({
            countryId,
            stateName: stateName.trim(),
            status: status ?? true,
        });
        return ResponseService.created(res, state, 'State created successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateState = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'State id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid state id');

        const state = await stateModel.findOne({
            where: { id, is_deleted: false },
        });
        if (!state) return ResponseService.notFound(res, 'State not found');

        const { stateName, status } = req.body;
        if (!stateName || !stateName.trim()) {
            return ResponseService.badRequest(res, 'State name is required');
        }

        const countryId = req.body.countryId === undefined ? state.countryId : req.body.countryId;
        if (!UUID_REGEX.test(countryId)) return ResponseService.badRequest(res, 'Invalid country id');

        if (countryId !== state.countryId) {
            const country = await countryModel.findOne({
                where: { id: countryId, is_deleted: false },
            });
            if (!country) return ResponseService.notFound(res, 'Country not found');
        }

        const duplicate = await stateModel.findOne({
            where: {
                countryId,
                stateName: { [Op.iLike]: stateName.trim() },
                is_deleted: false,
                id: { [Op.ne]: id },
            },
        });
        if (duplicate) {
            return ResponseService.badRequest(res, 'State already exist in this country');
        }

        await state.update({
            countryId,
            stateName: stateName.trim(),
            status: status ?? state.status,
        });
        return ResponseService.success(res, 'State updated successfully', state);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const deleteState = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'State id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid state id');

        const state = await stateModel.findOne({
            where: { id, is_deleted: false },
        });
        if (!state) return ResponseService.notFound(res, 'State not found');

        await state.update({ is_deleted: true });
        return ResponseService.success(res, 'State deleted successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};