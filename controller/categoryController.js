// controller/categoryController.js
import { Op, fn, col, where as sqlWhere } from "sequelize";
import { categoryModel } from "../model/categoryModel.js";
import ResponseService from "../utils/httpService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_NAME_LENGTH = 255;
const MAX_REMARKS_LENGTH = 255;

// Case-insensitive exact match (no LIKE wildcard issues with "_" or "%")
const nameEquals = (name) => sqlWhere(fn("lower", col("category_name")), name.toLowerCase());

const validateName = (name) => {
    if (typeof name !== "string" || !name.trim()) return "Category name is required";
    if (name.trim().length > MAX_NAME_LENGTH) return `Category name cannot exceed ${MAX_NAME_LENGTH} characters`;
    return null;
};

// undefined -> keep current value, "" / null / whitespace -> clear
const parseRemarks = (remarks, current = null) => {
    if (remarks === undefined) return { value: current };
    if (remarks === null || remarks === "") return { value: null };
    if (typeof remarks !== "string") return { error: "Remarks must be text" };
    const trimmed = remarks.trim();
    if (trimmed.length > MAX_REMARKS_LENGTH) {
        return { error: `Remarks cannot exceed ${MAX_REMARKS_LENGTH} characters` };
    }
    return { value: trimmed || null };
};

export const getCategoryData = async (req, res) => {
    try {
        const categories = await categoryModel.findAll({
            where: { is_deleted: false },
            order: [["category_name", "ASC"]],
        });
        return ResponseService.success(res, "Success", categories);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const createCategory = async (req, res) => {
    try {
        const { category_name, remarks, status } = req.body;

        const nameError = validateName(category_name);
        if (nameError) return ResponseService.badRequest(res, nameError);

        const parsedRemarks = parseRemarks(remarks);
        if (parsedRemarks.error) return ResponseService.badRequest(res, parsedRemarks.error);

        if (status !== undefined && typeof status !== "boolean") {
            return ResponseService.badRequest(res, "Status must be true or false");
        }

        const name = category_name.trim();
        const exists = await categoryModel.findOne({
            where: { [Op.and]: [nameEquals(name), { is_deleted: false }] },
        });
        if (exists) return ResponseService.badRequest(res, "Category already exist");

        const category = await categoryModel.create({
            category_name: name,
            remarks: parsedRemarks.value,
            status: status ?? true,
        });
        return ResponseService.created(res, category, "Category created successfully");
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const updateCategory = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, "Category id is required");
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid category id");

        const category = await categoryModel.findOne({ where: { id, is_deleted: false } });
        if (!category) return ResponseService.notFound(res, "Category not found");

        const { category_name, remarks, status } = req.body;

        const nameError = validateName(category_name);
        if (nameError) return ResponseService.badRequest(res, nameError);

        const parsedRemarks = parseRemarks(remarks, category.remarks);
        if (parsedRemarks.error) return ResponseService.badRequest(res, parsedRemarks.error);

        if (status !== undefined && typeof status !== "boolean") {
            return ResponseService.badRequest(res, "Status must be true or false");
        }

        const name = category_name.trim();
        const duplicate = await categoryModel.findOne({
            where: { [Op.and]: [nameEquals(name), { is_deleted: false, id: { [Op.ne]: id } }] },
        });
        if (duplicate) return ResponseService.badRequest(res, "Category already exist");

        await category.update({
            category_name: name,
            remarks: parsedRemarks.value,
            status: status ?? category.status,
        });
        return ResponseService.success(res, "Category updated successfully", category);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const deleteCategory = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return ResponseService.badRequest(res, "Category id is required");
        if (!UUID_REGEX.test(id)) return ResponseService.badRequest(res, "Invalid category id");

        const category = await categoryModel.findOne({ where: { id, is_deleted: false } });
        if (!category) return ResponseService.notFound(res, "Category not found");

        await category.update({ is_deleted: true });
        return ResponseService.success(res, "Category deleted successfully");
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};