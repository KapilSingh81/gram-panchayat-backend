import { Op } from "sequelize";
import countryModel from "../model/countryModel.js";
import ResponseService from "../utils/httpService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COUNTRY_CODE_REGEX = /^[A-Z]{2}$/;

const normalizeCode = (code) => {
    if (code === undefined || code === null) return null;
    const value = String(code).trim().toUpperCase();
    return value === '' ? null : value;
};

export const getCountryData = async (req, res) => {
    try {
        const countryData = await countryModel.findAll({
            where: { is_deleted: false },
            order: [['name', 'ASC']],
        });
        return ResponseService.success(res, 'Success', countryData);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const createCountry = async (req, res) => {
    try {
        const { name, status } = req.body;
        if (!name || !name.trim()) {
            return ResponseService.badRequest(res, 'Country name is required');
        }

        const countryCode = normalizeCode(req.body.countryCode);
        if (!countryCode) {
            return ResponseService.badRequest(res, 'Country code is required');
        }
        if (!COUNTRY_CODE_REGEX.test(countryCode)) {
            return ResponseService.badRequest(res, 'Country code must be 2 letters (e.g. IN, US)');
        }

        const checkName = await countryModel.findOne({
            where: { name: { [Op.iLike]: name.trim() }, is_deleted: false },
        });
        if (checkName) {
            return ResponseService.badRequest(res, 'Country already exist');
        }

        const checkCode = await countryModel.findOne({
            where: { countryCode, is_deleted: false },
        });
        if (checkCode) {
            return ResponseService.badRequest(res, 'Country code already exist');
        }

        const country = await countryModel.create({
            name: name.trim(),
            countryCode,
            status: status ?? true,
        });
        return ResponseService.created(res, country, 'Country created successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateCountry = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Country id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid country id');

        const country = await countryModel.findOne({
            where: { id, is_deleted: false },
        });
        if (!country) return ResponseService.notFound(res, 'Country not found');

        const { name, status } = req.body;
        if (!name || !name.trim()) {
            return ResponseService.badRequest(res, 'Country name is required');
        }

        const countryCode = req.body.countryCode === undefined
            ? country.countryCode
            : normalizeCode(req.body.countryCode);
        if (!countryCode) {
            return ResponseService.badRequest(res, 'Country code is required');
        }
        if (!COUNTRY_CODE_REGEX.test(countryCode)) {
            return ResponseService.badRequest(res, 'Country code must be 2 letters (e.g. IN, US)');
        }

        const duplicate = await countryModel.findOne({
            where: {
                name: { [Op.iLike]: name.trim() },
                is_deleted: false,
                id: { [Op.ne]: id },
            },
        });
        if (duplicate) {
            return ResponseService.badRequest(res, 'Country name already exist');
        }

        if (countryCode !== country.countryCode) {
            const duplicateCode = await countryModel.findOne({
                where: { countryCode, is_deleted: false, id: { [Op.ne]: id } },
            });
            if (duplicateCode) {
                return ResponseService.badRequest(res, 'Country code already exist');
            }
        }

        await country.update({
            name: name.trim(),
            countryCode,
            status: status ?? country.status,
        });
        return ResponseService.success(res, 'Country updated successfully', country);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const deleteCountry = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Country id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid country id');

        const country = await countryModel.findOne({
            where: { id, is_deleted: false },
        });
        if (!country) return ResponseService.notFound(res, 'Country not found');

        await country.update({ is_deleted: true });
        return ResponseService.success(res, 'Country deleted successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};