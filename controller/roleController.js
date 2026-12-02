import { Op } from "sequelize";
import { roleModel } from "../model/roleModel.js";
import ResponseService from "../utils/httpService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_NAME_LENGTH = 100;

export const getRoleData = async (req, res) => {
    try {
        const roles = await roleModel.findAll({
            where: { is_deleted: false },
            order: [['name', 'ASC']],
        });
        return ResponseService.success(res, 'Success', roles);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const createRole = async (req, res) => {
    try {
        const { name, status } = req.body;
        if (!name || !name.trim()) {
            return ResponseService.badRequest(res, 'Role name is required');
        }
        if (name.trim().length > MAX_NAME_LENGTH) {
            return ResponseService.badRequest(res, `Role name must be at most ${MAX_NAME_LENGTH} characters`);
        }

        const checkRole = await roleModel.findOne({
            where: { name: { [Op.iLike]: name.trim() }, is_deleted: false },
        });
        if (checkRole) {
            return ResponseService.badRequest(res, 'Role already exist');
        }

        const role = await roleModel.create({
            name: name.trim(),
            status: status ?? true,
        });
        return ResponseService.created(res, role, 'Role created successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateRole = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Role id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid role id');

        const role = await roleModel.findOne({ where: { id, is_deleted: false } });
        if (!role) return ResponseService.notFound(res, 'Role not found');

        const { name, status } = req.body;
        if (!name || !name.trim()) {
            return ResponseService.badRequest(res, 'Role name is required');
        }
        if (name.trim().length > MAX_NAME_LENGTH) {
            return ResponseService.badRequest(res, `Role name must be at most ${MAX_NAME_LENGTH} characters`);
        }

        const duplicate = await roleModel.findOne({
            where: {
                name: { [Op.iLike]: name.trim() },
                is_deleted: false,
                id: { [Op.ne]: id },
            },
        });
        if (duplicate) {
            return ResponseService.badRequest(res, 'Role name already exist');
        }

        await role.update({
            name: name.trim(),
            status: status ?? role.status,
        });
        return ResponseService.success(res, 'Role updated successfully', role);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const deleteRole = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, 'Role id is required');
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, 'Invalid role id');

        const role = await roleModel.findOne({ where: { id, is_deleted: false } });
        if (!role) return ResponseService.notFound(res, 'Role not found');

        await role.update({ is_deleted: true });
        return ResponseService.success(res, 'Role deleted successfully');
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};