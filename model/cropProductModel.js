import { DataTypes } from "sequelize";
import { dbConnect } from "../config/db.config.js";
import { toIST } from "../utils/dateFormate.js";
import { jsonArrayField } from "../utils/helper.js";
import { CROP_CATEGORIES, CROP_UNITS, QUALITY_GRADES } from "../utils/unitConverter.js";
import userModel from "./userModel.js";
import villageMasterModel from "./villageMasterModel.js";
import gramPanchayatModel from "./gramPanchayatModel.js";
import blockModel from "./blockModel.js";
import subDistrictModel from "./subDistrictModel.js";
import districtModel from "./districtModel.js";
import stateModel from "./stateModel.js";

const cropProductModel = dbConnect.define(
    "crop_products",
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
            allowNull: false,
        },
        villagerId: {
            type: DataTypes.UUID,
            allowNull: false,
        },
        stateId: { type: DataTypes.UUID, allowNull: true },
        districtId: { type: DataTypes.UUID, allowNull: true },
        subDistrictId: { type: DataTypes.UUID, allowNull: true },
        blockId: { type: DataTypes.UUID, allowNull: true },
        gramPanchayatId: { type: DataTypes.UUID, allowNull: true },
        villageId: { type: DataTypes.UUID, allowNull: true },
        cropName: {
            type: DataTypes.STRING(150),
            allowNull: false,
        },
        cropCategory: {
            type: DataTypes.ENUM(...CROP_CATEGORIES),
            allowNull: false,
            defaultValue: "GRAINS",
        },
        variety: {
            type: DataTypes.STRING(120),
            allowNull: true,
        },
        description: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        qualityGrade: {
            type: DataTypes.ENUM(...QUALITY_GRADES),
            allowNull: false,
            defaultValue: "GRADE_A",
        },
        isOrganic: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
        },
        harvestDate: {
            type: DataTypes.DATEONLY,
            allowNull: true,
        },
        stockQuantity: {
            type: DataTypes.DECIMAL(12, 3),
            allowNull: false,
            defaultValue: 0,
            get() {
                const v = this.getDataValue("stockQuantity");
                return v === null || v === undefined ? 0 : Number(v);
            },
        },
        stockUnit: {
            type: DataTypes.ENUM(...CROP_UNITS),
            allowNull: false,
            defaultValue: "KG",
        },
        basePricePerUnit: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0,
            get() {
                const v = this.getDataValue("basePricePerUnit");
                return v === null || v === undefined ? 0 : Number(v);
            },
        },
        priceTiers: jsonArrayField("priceTiers"),
        images: jsonArrayField("images"),
        shelfLifeDays: {
            type: DataTypes.INTEGER,
            allowNull: true,
        },
        minOrderNote: {
            type: DataTypes.STRING(250),
            allowNull: true,
        },
        isActive: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true,
        },
        is_deleted: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
        },
        createdAt: {
            type: DataTypes.DATE,
            get() {
                return toIST(this.getDataValue("createdAt"));
            },
        },
        updatedAt: {
            type: DataTypes.DATE,
            get() {
                return toIST(this.getDataValue("updatedAt"));
            },
        },
    },
    {
        tableName: "crop_products",
        timestamps: true,
        indexes: [
            { fields: ["villagerId"] },
            { fields: ["villageId"] },
            { fields: ["cropCategory"] },
            { fields: ["isActive", "is_deleted"] },
            { fields: ["createdAt"] },
        ],
    }
);

cropProductModel.belongsTo(userModel, { foreignKey: "villagerId", as: "villager" });
cropProductModel.belongsTo(stateModel, { foreignKey: "stateId", as: "state" });
cropProductModel.belongsTo(districtModel, { foreignKey: "districtId", as: "district" });
cropProductModel.belongsTo(subDistrictModel, { foreignKey: "subDistrictId", as: "subDistrict" });
cropProductModel.belongsTo(blockModel, { foreignKey: "blockId", as: "block" });
cropProductModel.belongsTo(gramPanchayatModel, { foreignKey: "gramPanchayatId", as: "gramPanchayat" });
cropProductModel.belongsTo(villageMasterModel, { foreignKey: "villageId", as: "village" });

export default cropProductModel;
