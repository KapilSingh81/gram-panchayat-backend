import { Op } from "sequelize";
import countryModel from "../model/countryModel.js";
import stateModel from "../model/stateModel.js";
import districtModel from "../model/districtModel.js";
import subDistrictModel from "../model/subDistrictModel.js";
import blockModel from "../model/blockModel.js";
import gramPanchayatModel from "../model/gramPanchayatModel.js";
import villageMasterModel from "../model/villageMasterModel.js";
import { roleModel } from "../model/roleModel.js";
import { categoryModel } from "../model/categoryModel.js";
import ResponseService from "../utils/httpService.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_COUNTRY_ID = "44fc35db-1a9c-4687-ab6d-f1bcc34b8e54";

/**
 * Builds an active-record dropdown handler with optional parent UUID filtering.
 */
const createDdlHandler = ({
    model,
    attributes,
    orderField,
    parentKey = null,
    parentLabel = null,
    defaultParentId = null,
}) => async (req, res) => {
    try {
        const where = { status: true, is_deleted: false };

        if (parentKey) {
            const rawParentId = req.query[parentKey];
            let parentId = defaultParentId;

            if (rawParentId !== undefined && rawParentId !== "") {
                if (typeof rawParentId !== "string") {
                    return ResponseService.badRequest(res, `Invalid ${parentLabel} id`);
                }
                const trimmed = rawParentId.trim();
                if (trimmed) {
                    parentId = trimmed;
                }
            }

            if (parentId) {
                if (!UUID_REGEX.test(parentId)) {
                    return ResponseService.badRequest(res, `Invalid ${parentLabel} id`);
                }
                where[parentKey] = parentId;
            }
        }

        const list = await model.findAll({
            where,
            attributes,
            order: [[orderField, "ASC"]],
        });
        return ResponseService.success(res, "Success", list);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const getCountryDdl = createDdlHandler({
    model: countryModel,
    attributes: ["id", "name", "countryCode"],
    orderField: "name",
});

export const getStateDdl = createDdlHandler({
    model: stateModel,
    attributes: ["id", "stateName", "countryId"],
    orderField: "stateName",
    parentKey: "countryId",
    parentLabel: "country",
    defaultParentId: DEFAULT_COUNTRY_ID,
});

export const getDistrictDdl = createDdlHandler({
    model: districtModel,
    attributes: ["id", "name", "stateId"],
    orderField: "name",
    parentKey: "stateId",
    parentLabel: "state",
});

export const getSubDistrictDdl = createDdlHandler({
    model: subDistrictModel,
    attributes: ["id", "name", "districtId"],
    orderField: "name",
    parentKey: "districtId",
    parentLabel: "district",
});

export const getBlockDdl = createDdlHandler({
    model: blockModel,
    attributes: ["id", "name", "subDistrictId"],
    orderField: "name",
    parentKey: "subDistrictId",
    parentLabel: "sub-district",
});

export const getGramPanchayatDdl = createDdlHandler({
    model: gramPanchayatModel,
    attributes: ["id", "name", "blockId"],
    orderField: "name",
    parentKey: "blockId",
    parentLabel: "block",
});

export const getVillageDdl = async (req, res) => {
    try {
        const { blockId, gramPanchayatId } = req.query;
        const where = { status: true, is_deleted: false };

        if (blockId) {
            if (!UUID_REGEX.test(String(blockId).trim())) {
                return ResponseService.badRequest(res, "Invalid block id");
            }
            const cleanBlockId = String(blockId).trim();
            where[Op.or] = [{ blockId: cleanBlockId }, { "$gramPanchayat.blockId$": cleanBlockId }];
        }

        if (gramPanchayatId) {
            if (!UUID_REGEX.test(String(gramPanchayatId).trim())) {
                return ResponseService.badRequest(res, "Invalid gram panchayat id");
            }
            where.gramPanchayatId = String(gramPanchayatId).trim();
        }

        const list = await villageMasterModel.findAll({
            where,
            attributes: ["id", "name", "blockId", "gramPanchayatId"],
            include: blockId
                ? [{ model: gramPanchayatModel, as: "gramPanchayat", attributes: [], required: false }]
                : [],
            order: [["name", "ASC"]],
        });
        return ResponseService.success(res, "Success", list);
    } catch (err) {
        console.error(err.message);
        return ResponseService.error(res, err.message);
    }
};

export const getRoleDdl = createDdlHandler({
    model: roleModel,
    attributes: ["id", "name"],
    orderField: "name",
});

export const getCategoryDdl = createDdlHandler({
    model: categoryModel,
    attributes: ["id", "category_name", "remarks"],
    orderField: "category_name",
});
